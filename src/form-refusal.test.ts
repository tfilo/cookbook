import { FieldApi, FormApi } from '@tanstack/react-form';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { showToast } from './components/toast';
import { placeRefusal } from './form-refusal';
import { UNEXPECTED } from './run-action';

vi.mock('./components/toast', () => ({ showToast: vi.fn() }));

type Code = 'QUANTITY_REQUIRED' | 'UNIT_GONE' | 'CATEGORY_GONE' | 'NOT_FOUND' | typeof UNEXPECTED;

const fieldOfError = { QUANTITY_REQUIRED: 'quantity', UNIT_GONE: 'unit', CATEGORY_GONE: 'category' } as const;

/**
 * A form like the Ingredient one would be, whose `category` field is not on screen. The server answers each submit with the next of
 * `answers`: a code it refuses with, or `null` when it accepts.
 */
function openForm(...answers: (Code | null)[]) {
    const server = vi.fn<(values: unknown) => Code | null>(() => answers.shift() ?? null);
    const form = new FormApi({
        defaultValues: { quantity: '', unit: 'kg', category: 'soups' },
        validators: {
            onChange: ({ value }) => (value.unit === '' ? { fields: { unit: 'required' } } : undefined)
        },
        onSubmit: ({ value, formApi }) => {
            const error = server(value);
            if (error !== null) {
                placeRefusal(
                    formApi,
                    fieldOfError,
                    { error, message: `message of ${error}` },
                    { testId: 'test-error', containerId: 'modal' }
                );
            }
        }
    });
    form.mount();
    const quantity = new FieldApi({ form, name: 'quantity' });
    const unit = new FieldApi({ form, name: 'unit' });
    quantity.mount();
    unit.mount();
    return { form, quantity, unit, server };
}

describe('placeRefusal', () => {
    beforeEach(() => {
        vi.mocked(showToast).mockClear();
    });

    it('shows a refusal under its field and blocks submitting the same values again', async () => {
        const { form, quantity, unit, server } = openForm('QUANTITY_REQUIRED');

        await form.handleSubmit();
        expect(quantity.state.meta.errors).toEqual(['message of QUANTITY_REQUIRED']);
        expect(unit.state.meta.errors).toEqual([]);
        expect(showToast).not.toHaveBeenCalled();

        await form.handleSubmit();
        expect(server).toHaveBeenCalledTimes(1);
        expect(quantity.state.meta.errors).toEqual(['message of QUANTITY_REQUIRED']);
    });

    it('clears the refusal when another field changes, so the form can be submitted again', async () => {
        const { form, quantity, unit, server } = openForm('QUANTITY_REQUIRED');
        await form.handleSubmit();

        unit.handleChange('pinch');
        expect(quantity.state.meta.errors).toEqual([]);

        await form.handleSubmit();
        expect(server).toHaveBeenCalledTimes(2);
    });

    it('clears the refusal when its own field changes', async () => {
        const { form, quantity, server } = openForm('QUANTITY_REQUIRED');
        await form.handleSubmit();

        quantity.handleChange('250');
        expect(quantity.state.meta.errors).toEqual([]);

        await form.handleSubmit();
        expect(server).toHaveBeenCalledTimes(2);
    });

    it('keeps the refusal when the User only moves between fields', async () => {
        const { form, quantity, unit, server } = openForm('QUANTITY_REQUIRED');
        await form.handleSubmit();

        quantity.handleBlur();
        unit.handleBlur();
        expect(quantity.state.meta.errors).toEqual(['message of QUANTITY_REQUIRED']);

        await form.handleSubmit();
        expect(server).toHaveBeenCalledTimes(1);

        unit.handleChange('pinch');
        expect(quantity.state.meta.errors).toEqual([]);
    });

    it('shows a second refusal after a fix, which can be fixed as well', async () => {
        const { form, quantity, unit, server } = openForm('QUANTITY_REQUIRED', 'UNIT_GONE');
        await form.handleSubmit();
        unit.handleChange('pinch');

        await form.handleSubmit();
        expect(quantity.state.meta.errors).toEqual([]);
        expect(unit.state.meta.errors).toEqual(['message of UNIT_GONE']);

        quantity.handleChange('250');
        expect(unit.state.meta.errors).toEqual([]);
        await form.handleSubmit();
        expect(server).toHaveBeenCalledTimes(3);
    });

    it("keeps another field's validation error when it clears the refusal", async () => {
        const { form, quantity, unit } = openForm('QUANTITY_REQUIRED');
        await form.handleSubmit();

        unit.handleChange('');
        expect(quantity.state.meta.errors).toEqual([]);
        expect(unit.state.meta.errors).toEqual(['required']);

        quantity.handleChange('250');
        expect(unit.state.meta.errors).toEqual(['required']);
    });

    it.each([
        ['a refusal about no field', 'NOT_FOUND'],
        ['an unexpected failure', UNEXPECTED],
        ['a refusal about a field that is not on screen', 'CATEGORY_GONE']
    ] as const)('shows %s in a toast and lets the User submit again', async (_, error) => {
        const { form, server } = openForm(error);

        await form.handleSubmit();
        expect(showToast).toHaveBeenCalledExactlyOnceWith('error', `message of ${error}`, {
            testId: 'test-error',
            containerId: 'modal'
        });

        await form.handleSubmit();
        expect(server).toHaveBeenCalledTimes(2);
    });

    it('shows a refusal in a toast once its field has left the screen', async () => {
        const { form, server } = openForm('CATEGORY_GONE');
        const unmountCategory = new FieldApi({ form, name: 'category' }).mount();
        unmountCategory();

        await form.handleSubmit();
        expect(showToast).toHaveBeenCalledOnce();

        await form.handleSubmit();
        expect(server).toHaveBeenCalledTimes(2);
    });

    it('does not accept a field the form does not have', () => {
        const { form } = openForm();
        const refuse = () =>
            placeRefusal(
                form,
                // @ts-expect-error -- 'množstvo' is a typo; the typecheck fails if it is ever accepted.
                { QUANTITY_REQUIRED: 'množstvo' },
                { error: 'QUANTITY_REQUIRED', message: '' },
                { testId: 'test-error' }
            );
        expect(refuse).not.toThrow();
    });
});
