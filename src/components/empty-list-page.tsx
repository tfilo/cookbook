import { Notice, Page } from '@tfilo/tope-ui';
import { useTranslation } from 'react-i18next';

/** A list page that cannot be filled yet: its title and its empty state, both from the translation keys under `list`. */
export function EmptyListPage({ list }: Readonly<{ list: 'tags' | 'units' | 'categories' }>) {
    const { t } = useTranslation();

    return (
        <Page
            data-testid={list}
            title={t(`${list}.title`)}
        >
            <Notice data-testid={`${list}-empty`}>{t(`${list}.empty`)}</Notice>
        </Page>
    );
}
