import { Notice } from '@tfilo/tope-ui';
import type { ReactNode } from 'react';
import { MessagePage } from './message-page';

/**
 * The page an emailed link opens when the link is refused (invalid, used or expired): why, and one way to go on. The
 * message has the test id `<data-testid>-error`.
 */
export function InvalidLinkPage({
    title,
    message,
    action,
    'data-testid': testId
}: Readonly<{ title: string; message: string; action: ReactNode; 'data-testid': string }>) {
    return (
        <MessagePage
            data-testid={testId}
            title={title}
            action={action}
        >
            <Notice
                variant='danger'
                data-testid={`${testId}-error`}
            >
                {message}
            </Notice>
        </MessagePage>
    );
}
