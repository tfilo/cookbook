import { useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import type { ActionResult } from '../action-result';
import { runAction, type UNEXPECTED } from '../run-action';
import { showOutcome } from './toast';

type DeleteConfirmationOptions<T, E extends string> = {
    /** The page whose toasts tell how the delete went, such as `units`. */
    page: string;
    /** The server function call that deletes `item`. */
    remove: (item: T) => Promise<ActionResult<unknown, E>>;
    /** The success message after `item` was deleted. */
    deletedMessage: (item: T) => string;
    /** The message of a refused or failed delete. */
    errorMessage: (error: E | typeof UNEXPECTED) => string;
};

/**
 * A list page's delete: the item the User asked to delete, waiting for them to confirm it in the `DeleteModal` (`delete-modal.tsx`), and
 * whether an action is running, during which the page's buttons are disabled. A confirmed delete shows how it went
 * and reloads the page in every case: a refusal usually means another Admin acted first.
 */
export function useDeleteConfirmation<T, E extends string>({
    page,
    remove,
    deletedMessage,
    errorMessage
}: DeleteConfirmationOptions<T, E>) {
    const router = useRouter();
    const [deleting, setDeleting] = useState<T | null>(null);
    const [busy, setBusy] = useState(false);

    /** Closes the question, and deletes the item when the User confirmed. */
    const close = async (confirm: boolean) => {
        const item = deleting;
        setDeleting(null);
        if (!confirm || item === null) {
            return;
        }
        setBusy(true);
        try {
            const outcome = await runAction(() => remove(item));
            showOutcome(
                page,
                outcome.ok ? { kind: 'success', message: deletedMessage(item) } : { kind: 'error', message: errorMessage(outcome.error) }
            );
            await router.invalidate();
        } finally {
            setBusy(false);
        }
    };

    return { deleting, askToDelete: setDeleting, close, busy, setBusy };
}
