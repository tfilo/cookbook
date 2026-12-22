import { Notice, Page } from '@tfilo/tope-ui';
import { useBackToRecipes } from './recipes-return';

/** The Recipe form's page when the form cannot open: its title and why, with Back returning to Recepty. */
export function RecipeFormLoadError({ title, message }: Readonly<{ title: string; message: string }>) {
    const back = useBackToRecipes();
    return (
        <Page
            data-testid='recipe-form'
            title={title}
            onBack={back}
        >
            <Notice
                variant='danger'
                data-testid='recipe-form-load-error'
            >
                {message}
            </Notice>
        </Page>
    );
}
