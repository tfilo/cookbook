/* eslint-disable react-refresh/only-export-components */
import { createFileRoute } from '@tanstack/react-router';
import { Page, Section } from '@tfilo/tope-ui';
import { useTranslation } from 'react-i18next';
import { NamedList, type NamedListFunctions } from '../../named-lists/named-list-page';
import { onlyFor } from '../../permissions/page-guard';
import { canManageUnits } from '../../permissions/permissions';
import { runAction } from '../../run-action';
import { createUnitGroupFn, deleteUnitGroupFn, listUnitGroupsFn, renameUnitGroupFn } from '../../units/unit-groups.functions';
import { UnitList } from '../../units/unit-list';
import { listUnitsFn } from '../../units/units.functions';

// Jednotky: the Admin's named list of Unit groups and the Units in them, on one page. Each server function checks
// canManageUnits itself.
export const Route = createFileRoute('/_authenticated/units')({
    beforeLoad: onlyFor(canManageUnits),
    loader: async () => {
        const [unitGroups, units] = await Promise.all([runAction(() => listUnitGroupsFn()), runAction(() => listUnitsFn())]);
        return { unitGroups, units };
    },
    component: UnitsPage
});

const unitGroupFunctions: NamedListFunctions = {
    create: (name) => createUnitGroupFn({ data: { name } }),
    rename: (id, name) => renameUnitGroupFn({ data: { id, name } }),
    remove: (id) => deleteUnitGroupFn({ data: { id } })
};

function UnitsPage() {
    const { t } = useTranslation();
    const { unitGroups, units } = Route.useLoaderData();

    return (
        <Page
            data-testid='units'
            title={t('units.title')}
        >
            <Section
                title={t('unitGroups.title')}
                hasBorder={false}
            >
                <NamedList
                    list='unitGroups'
                    items={unitGroups}
                    functions={unitGroupFunctions}
                />
            </Section>
            {/* When the Unit groups failed to load, their section says so; no Unit could be added or moved anyway. */}
            {unitGroups.ok && (
                <Section
                    title={t('units.sectionTitle')}
                    hasBorder={false}
                >
                    <UnitList
                        units={units}
                        unitGroups={unitGroups.value}
                    />
                </Section>
            )}
        </Page>
    );
}
