import { ArrowDownTrayIcon } from '@heroicons/react/16/solid';
import { Button, Flex, Notice, Section } from '@tfilo/tope-ui';
import { useTranslation } from 'react-i18next';

/** Lets an Admin download the whole cookbook as a Backup. */
export function ExportSection() {
    const { t } = useTranslation();

    return (
        <Section
            title={t('backup.export.title')}
            hasBorder
        >
            <Notice>{t('backup.export.intro')}</Notice>
            <Flex>
                <Button
                    as='a'
                    data-testid='profile-export-download'
                    href='/backup-export'
                    download
                    icon={ArrowDownTrayIcon}
                >
                    {t('backup.export.submit')}
                </Button>
            </Flex>
        </Section>
    );
}
