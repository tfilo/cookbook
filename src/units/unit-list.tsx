import { PlusIcon } from '@heroicons/react/16/solid';
import { useRouter } from '@tanstack/react-router';
import { Button, createColumns, Flex, Modal, Notice, Table } from '@tfilo/tope-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DeleteButton } from '../components/delete-button';
import { MobileRow } from '../components/mobile-row';
import { showOutcome } from '../components/toast';
import type { NamedItem } from '../named-lists/named-list.server';
import { runAction, type ActionOutcome } from '../run-action';
import { UnitModal, type UnitEditing } from './unit-modal';
import { unitErrorKey, type UnitErrorCode } from './units.errors';
import { deleteUnitFn } from './units.functions';
import type { Unit } from './units.server';

type Layout = 'table' | 'mobile';

/** Both layouts are in the page at once, so each button needs its own test id in each of them. */
const deleteTestId = (unit: Unit, layout: Layout) =>
    layout === 'mobile' ? `units-delete-mobile-${unit.name}` : `units-delete-${unit.name}`;

/**
 * The Units on Jednotky, sorted by Unit group, then by name, the Slovak way, with adding, changing and deleting them.
 * `units` is the route loader's result; `unitGroups` are those a Unit can be put in.
 */
export function UnitList({ units, unitGroups }: Readonly<{ units: ActionOutcome<Unit[], UnitErrorCode>; unitGroups: NamedItem[] }>) {
    const { t } = useTranslation();
    const router = useRouter();
    const [editing, setEditing] = useState<UnitEditing | null>(null);
    const [deleting, setDeleting] = useState<Unit | null>(null);
    const [busy, setBusy] = useState(false);

    /** Deletes a Unit, then reloads the page in every case: a refusal usually means another Admin acted first. */
    const remove = async (unit: Unit) => {
        setBusy(true);
        try {
            const outcome = await runAction(() => deleteUnitFn({ data: { id: unit.id } }));
            showOutcome(
                'units',
                outcome.ok
                    ? { kind: 'success', message: t('units.deleted', { name: unit.name }) }
                    : { kind: 'error', message: t(unitErrorKey(outcome.error)) }
            );
            await router.invalidate();
        } finally {
            setBusy(false);
        }
    };

    const requiresQuantity = (unit: Unit) => t(`units.requiresQuantity.${unit.requiresQuantity ? 'yes' : 'no'}`);

    const deleteButton = (unit: Unit, layout: Layout) => (
        <DeleteButton
            data-testid={deleteTestId(unit, layout)}
            label={t('units.delete')}
            disabled={busy}
            onClick={() => setDeleting(unit)}
        />
    );

    const columns = createColumns<Unit>([
        { header: t('units.columns.name'), accessor: 'name' },
        { header: t('units.columns.abbreviation'), accessor: 'abbreviation' },
        { header: t('units.columns.unitGroup'), accessor: 'unitGroupName' },
        { header: t('units.columns.requiresQuantity'), accessor: 'requiresQuantity', cell: requiresQuantity },
        {
            header: t('units.columns.actions'),
            accessor: 'id',
            additionalClassName: 'w-none whitespace-nowrap border-l text-right sticky right-none bg-white',
            cell: (unit) => deleteButton(unit, 'table')
        }
    ]);

    if (!units.ok) {
        return (
            <Notice
                variant='danger'
                data-testid='units-load-error'
            >
                {t(unitErrorKey(units.error))}
            </Notice>
        );
    }

    return (
        <>
            {unitGroups.length > 0 ? (
                <Flex justify='end'>
                    <Button
                        data-testid='units-create'
                        icon={PlusIcon}
                        disabled={busy}
                        onClick={() => setEditing({ kind: 'create' })}
                    >
                        {t('units.create')}
                    </Button>
                </Flex>
            ) : (
                <Notice data-testid='units-needs-unit-group'>{t('units.needsUnitGroup')}</Notice>
            )}
            {units.value.length > 0 ? (
                <Table
                    data-testid='units-table'
                    columns={columns}
                    data={units.value}
                    onRowClick={(unit) => {
                        if (!busy) {
                            setEditing({ kind: 'update', unit });
                        }
                    }}
                    renderMobileRow={(unit) => (
                        <MobileRow
                            title={unit.name}
                            aside={unit.abbreviation}
                            actions={deleteButton(unit, 'mobile')}
                        >
                            <p>{unit.unitGroupName}</p>
                            <p>
                                {t('units.columns.requiresQuantity')}: {requiresQuantity(unit)}
                            </p>
                        </MobileRow>
                    )}
                />
            ) : (
                unitGroups.length > 0 && <Notice data-testid='units-empty'>{t('units.empty')}</Notice>
            )}
            {editing && (
                <UnitModal
                    editing={editing}
                    unitGroups={unitGroups}
                    onCancel={() => setEditing(null)}
                    onSaved={async (message) => {
                        setEditing(null);
                        showOutcome('units', { kind: 'success', message });
                        await router.invalidate();
                    }}
                />
            )}
            <Modal
                data-testid='units-delete-modal'
                openModal={deleting !== null}
                variant='danger'
                title={t('units.deleteModal.title')}
                body={t('units.deleteModal.body', { name: deleting?.name ?? '' })}
                confirmLabel={t('units.deleteModal.confirm')}
                onClose={async (confirm) => {
                    const unit = deleting;
                    setDeleting(null);
                    if (confirm && unit) {
                        await remove(unit);
                    }
                }}
            />
        </>
    );
}
