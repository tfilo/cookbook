import { Column, Grid, useAppForm } from '@tfilo/tope-ui';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { FormModal } from '../components/form-modal';
import { placeRefusal } from '../form-refusal';
import type { NamedItem } from '../named-lists/named-list.server';
import { runAction } from '../run-action';
import type { UnitResult } from './unit-actions.server';
import { UnitErrorCode, unitErrorKey } from './units.errors';
import { createUnitFn, updateUnitFn } from './units.functions';
import { unitFormSchema, type UnitFormInput } from './units.schema';
import type { Unit } from './units.server';

/** The field a refusal is about, shown under that field; any other refusal is shown in a toast. */
const fieldOfError = {
    [UnitErrorCode.NAME_TAKEN]: 'name',
    [UnitErrorCode.UNIT_GROUP_NOT_FOUND]: 'unitGroupId'
} as const;

/** What the modal does: add a Unit, or change the one given. */
export type UnitEditing = { kind: 'create' } | { kind: 'update'; unit: Unit };

/** The form's values: the Unit group is '' until one is chosen. */
type UnitFormValues = { name: string; abbreviation: string; unitGroupId: string; requiresQuantity: boolean };

/** Everything that differs between adding and changing, decided once. */
function modeOf(editing: UnitEditing): {
    modal: 'createModal' | 'updateModal';
    savedKey: 'created' | 'updated';
    initialValues: UnitFormValues;
    save: (values: UnitFormInput) => Promise<UnitResult<unknown>>;
} {
    switch (editing.kind) {
        case 'create':
            return {
                modal: 'createModal',
                savedKey: 'created',
                initialValues: { name: '', abbreviation: '', unitGroupId: '', requiresQuantity: true },
                save: (values: UnitFormInput) => createUnitFn({ data: values })
            };
        case 'update': {
            const { id, name, abbreviation, unitGroupId, requiresQuantity } = editing.unit;
            return {
                modal: 'updateModal',
                savedKey: 'updated',
                initialValues: { name, abbreviation, unitGroupId, requiresQuantity },
                save: (values: UnitFormInput) => updateUnitFn({ data: { id, ...values } })
            };
        }
    }
}

/**
 * The Admin adds a Unit to one of `unitGroups`, or changes one, possibly moving it to another Unit group. Rendered
 * only while open, so the fields start empty or at the Unit's current values. `onSaved` is told the success message.
 */
export function UnitModal({
    editing,
    unitGroups,
    onCancel,
    onSaved
}: Readonly<{
    editing: UnitEditing;
    unitGroups: NamedItem[];
    onCancel: () => void;
    onSaved: (message: string) => Promise<void>;
}>) {
    const { t } = useTranslation();
    const toastContainerId = useId();
    const { modal, savedKey, initialValues, save } = modeOf(editing);

    const form = useAppForm({
        defaultValues: initialValues,
        validators: {
            onChange: unitFormSchema
        },
        onSubmit: async ({ value, formApi }) => {
            const values = unitFormSchema.parse(value);
            const result = await runAction<unknown, UnitErrorCode>(() => save(values));
            if (!result.ok) {
                placeRefusal(
                    formApi,
                    fieldOfError,
                    { error: result.error, message: t(unitErrorKey(result.error)) },
                    { testId: 'units-modal-error', containerId: toastContainerId }
                );
                return;
            }
            await onSaved(t(`units.${savedKey}`, { name: values.name }));
        }
    });

    return (
        <FormModal
            data-testid='units-modal'
            open
            title={t(`units.${modal}.title`)}
            confirmLabel={t(`units.${modal}.confirm`)}
            onSubmit={() => form.handleSubmit()}
            onCancel={onCancel}
            toastContainerId={toastContainerId}
        >
            <Grid maxRows={1}>
                <Column>
                    <form.AppField name='name'>
                        {(field) => (
                            <field.Input
                                data-testid='units-name'
                                label={t('units.columns.name')}
                                autoComplete='off'
                                required
                            />
                        )}
                    </form.AppField>
                </Column>
                <Column>
                    <form.AppField name='abbreviation'>
                        {(field) => (
                            <field.Input
                                data-testid='units-abbreviation'
                                label={t('units.columns.abbreviation')}
                                autoComplete='off'
                                required
                            />
                        )}
                    </form.AppField>
                </Column>
                <Column>
                    <form.AppField name='unitGroupId'>
                        {(field) => (
                            <field.Select
                                data-testid='units-unitGroup'
                                label={t('units.columns.unitGroup')}
                                title={t('units.columns.unitGroup')}
                                compact
                                placeholder={t('units.chooseUnitGroup')}
                                required
                                options={unitGroups.map(({ id, name }) => ({ value: id, label: name }))}
                            />
                        )}
                    </form.AppField>
                </Column>
                <Column>
                    <form.AppField name='requiresQuantity'>
                        {(field) => (
                            <field.Switch
                                data-testid='units-requiresQuantity'
                                label={t('units.columns.requiresQuantity')}
                            />
                        )}
                    </form.AppField>
                    <p className='text-sm text-secondary'>{t('units.requiresQuantityHint')}</p>
                </Column>
            </Grid>
        </FormModal>
    );
}
