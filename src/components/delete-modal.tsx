import { Modal } from '@tfilo/tope-ui';

/** The question before a delete that `useDeleteConfirmation` waits for: open while it has an item. */
export function DeleteModal<T>({
    confirmation,
    title,
    body,
    confirmLabel,
    'data-testid': testId
}: Readonly<{
    confirmation: { deleting: T | null; close: (confirm: boolean) => Promise<void> };
    title: string;
    /** What deleting `item` does. */
    body: (item: T) => string;
    confirmLabel: string;
    'data-testid': string;
}>) {
    const { deleting, close } = confirmation;
    return (
        <Modal
            data-testid={testId}
            openModal={deleting !== null}
            variant='danger'
            title={title}
            body={deleting === null ? '' : body(deleting)}
            confirmLabel={confirmLabel}
            onClose={close}
        />
    );
}
