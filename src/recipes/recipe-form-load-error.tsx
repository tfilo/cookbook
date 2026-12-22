import { useRouter } from '@tanstack/react-router';
import { Notice, Page } from '@tfilo/tope-ui';
import { lastRecipesSearch } from './recipes-return';

/** The Recipe form's page when the form cannot open: its title and why, with Back returning to Recepty. */
export function RecipeFormLoadError({ title, message }: Readonly<{ title: string; message: string }>) {
    const router = useRouter();
    return (
        <Page
            data-testid='recipe-form'
            title={title}
            onBack={() => router.navigate({ to: '/', search: lastRecipesSearch() })}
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
