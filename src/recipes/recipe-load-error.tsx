import { Notice, Page } from '@tfilo/tope-ui';
import { useBackToRecipes } from './recipes-return';

type RecipeLoadErrorProps = Readonly<{
    /** The page's test id; its Notice's is the same with `-load-error`. */
    testId: string;
    title?: string;
    /** Why the page cannot be shown, translated. */
    message: string;
}>;

/** A Recipe's page, or the Recipe form, that cannot be shown: its title and why, with Back returning to Recepty. */
export function RecipeLoadError({ testId, title, message }: RecipeLoadErrorProps) {
    const back = useBackToRecipes();
    return (
        <Page
            data-testid={testId}
            title={title}
            onBack={back}
        >
            <Notice
                variant='danger'
                data-testid={`${testId}-load-error`}
            >
                {message}
            </Notice>
        </Page>
    );
}
