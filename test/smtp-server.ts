import { readFileSync } from 'node:fs';
import { createServer, type AddressInfo, type Socket } from 'node:net';
import { TLSSocket } from 'node:tls';

/** The self-signed certificate the server uses for STARTTLS, issued for `localhost`. No client trusts it by default. */
export const smtpServerCertificate = readFileSync(new URL('./fixtures/smtp-localhost.crt', import.meta.url), 'utf8');
const key = readFileSync(new URL('./fixtures/smtp-localhost.key', import.meta.url), 'utf8');

export type TestSmtpServer = {
    port: number;
    /** Every line clients sent, in order, commands and email content alike, and whether it arrived encrypted. */
    received: { line: string; encrypted: boolean }[];
    close: () => Promise<void>;
};

/** Starts a minimal SMTP server on a free port of `localhost` that accepts any login and any email. */
export async function startSmtpServer({ startTls }: { startTls: boolean }): Promise<TestSmtpServer> {
    const received: TestSmtpServer['received'] = [];
    const sockets = new Set<Socket>();

    function serve(socket: Socket, encrypted: boolean) {
        let buffered = '';
        let readingContent = false;
        const reply = (text: string) => socket.write(`${text}\r\n`);

        function answer(line: string) {
            if (readingContent) {
                if (line === '.') {
                    readingContent = false;
                    reply('250 Accepted');
                }
                return;
            }
            const command = line.split(' ')[0].toUpperCase();
            if (command === 'EHLO') {
                reply(['250-localhost', ...(startTls && !encrypted ? ['250-STARTTLS'] : []), '250 AUTH PLAIN'].join('\r\n'));
            } else if (command === 'STARTTLS' && startTls && !encrypted) {
                socket.removeAllListeners('data');
                reply('220 Ready to start TLS');
                serve(new TLSSocket(socket, { isServer: true, key, cert: smtpServerCertificate }), true);
            } else if (command === 'AUTH') {
                reply('235 Authenticated');
            } else if (command === 'MAIL' || command === 'RCPT') {
                reply('250 OK');
            } else if (command === 'DATA') {
                readingContent = true;
                reply('354 Send the email');
            } else if (command === 'QUIT') {
                reply('221 Bye');
                socket.end();
            } else {
                reply('502 Command not implemented');
            }
        }

        // A client that refuses the certificate breaks the connection off.
        socket.on('error', () => socket.destroy());
        socket.on('data', (chunk: Buffer) => {
            buffered += chunk.toString('utf8');
            const lines = buffered.split('\r\n');
            buffered = lines.pop() ?? '';
            for (const line of lines) {
                received.push({ line, encrypted });
                answer(line);
            }
        });
    }

    const server = createServer((socket) => {
        sockets.add(socket);
        socket.on('close', () => sockets.delete(socket));
        serve(socket, false);
        socket.write('220 localhost ESMTP\r\n');
    });
    await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));

    return {
        port: (server.address() as AddressInfo).port,
        received,
        close: () =>
            new Promise((resolve) => {
                server.close(() => resolve());
                for (const socket of sockets) {
                    socket.destroy();
                }
            })
    };
}
