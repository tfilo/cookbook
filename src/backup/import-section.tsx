import { Flex, List, Notice, Section, useAppForm } from '@tfilo/tope-ui';
import { useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { runAction, type ActionOutcome } from '../run-action';
import { backupFileSchema, sendBackup } from './backup-import';
import { backupErrorKey, BackupErrorCode } from './backup.errors';
import type { BackupProblem, ImportSummary } from './backup.types';

const emptyValues = { file: null as File | null };

type ImportOutcome = ActionOutcome<ImportSummary, BackupErrorCode, BackupProblem[]>;

/** How the last Import ended: what was added, or why nothing was. */
function ImportResultNotice({ outcome }: Readonly<{ outcome: ImportOutcome }>) {
    const { t } = useTranslation();

    if (!outcome.ok) {
        return (
            <Notice
                data-testid='profile-import-error'
                variant='danger'
            >
                {t(backupErrorKey(outcome.error))}
                {outcome.details && (
                    <List
                        data-testid='profile-import-problems'
                        items={outcome.details.map(({ place, message }) => (place === '' ? message : `${place}: ${message}`))}
                    />
                )}
            </Notice>
        );
    }
    const { recipes, pictures, unmatchedEmails } = outcome.value;
    return (
        <>
            <Notice
                data-testid='profile-import-done'
                variant='success'
            >
                {t('backup.import.done', { recipes, pictures })}
            </Notice>
            {unmatchedEmails.length > 0 && (
                <Notice
                    data-testid='profile-import-unmatched'
                    variant='warning'
                >
                    {t('backup.import.unmatched')}
                    <List items={unmatchedEmails} />
                </Notice>
            )}
        </>
    );
}

/**
 * Lets an Admin import a Backup of at most `maxMb` MB. How it ended stays on the page until the next Import, not in a
 * toast: its lists can be long, and the Admin needs them while fixing the file.
 */
export function ImportSection({ maxMb }: Readonly<{ maxMb: number }>) {
    const { t } = useTranslation();
    const router = useRouter();
    const [outcome, setOutcome] = useState<ImportOutcome | null>(null);

    const form = useAppForm({
        defaultValues: emptyValues,
        validators: {
            onChange: backupFileSchema(maxMb)
        },
        onSubmit: async ({ value, formApi }) => {
            const { file } = value;
            if (!file) {
                return;
            }
            setOutcome(null);
            const result = await runAction(() => sendBackup(file));
            setOutcome(result);
            if (result.ok) {
                formApi.reset();
                await router.invalidate();
            }
        }
    });

    return (
        <form
            onSubmit={(e) => {
                e.preventDefault();
                void form.handleSubmit();
            }}
            noValidate
        >
            <Section
                title={t('backup.import.title')}
                hasBorder
            >
                <Notice>{t('backup.import.intro')}</Notice>
                <form.AppField name='file'>
                    {(field) => (
                        <field.FileInput
                            data-testid='profile-import-file'
                            label={t('backup.import.file')}
                            hint={t('backup.import.fileHint', { max: maxMb })}
                            accept='.zip'
                            required
                        />
                    )}
                </form.AppField>
                <Flex>
                    <form.AppForm>
                        <form.Subscribe selector={(state) => state.isSubmitting}>
                            {(isSubmitting) => (
                                <form.SubscribeButton data-testid='profile-import-submit'>
                                    {t(isSubmitting ? 'backup.import.submitting' : 'backup.import.submit')}
                                </form.SubscribeButton>
                            )}
                        </form.Subscribe>
                    </form.AppForm>
                </Flex>
                {outcome && <ImportResultNotice outcome={outcome} />}
            </Section>
        </form>
    );
}
