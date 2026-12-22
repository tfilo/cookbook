import { ChevronLeftIcon, ChevronRightIcon, XMarkIcon } from '@heroicons/react/16/solid';
import { Button } from '@tfilo/tope-ui';
import { useEffect, useRef, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { keyStep, largeFilesToLoad, stepTo, swipeStep } from './picture-viewer-navigation';

type PictureViewerProps = {
    pictureIds: readonly string[];
    recipeName: string;
    /** The Picture shown, or null while the viewer is closed. */
    index: number | null;
    onIndexChange: (index: number) => void;
    /** Called when Escape or the close button closes the viewer. */
    onClose: () => void;
};

/**
 * A Recipe's Pictures full screen, one at a time in their large size, in a modal dialog: the page behind it is inert and
 * focus stays inside. Previous and next buttons, ArrowLeft and ArrowRight, and swiping move between them; Escape and
 * the close button close it. It loads only the large file of the Picture shown and, ahead, of the next one.
 */
export function PictureViewer({ pictureIds, recipeName, index, onIndexChange, onClose }: Readonly<PictureViewerProps>) {
    const { t } = useTranslation();
    const dialog = useRef<HTMLDialogElement>(null);
    const open = index !== null;

    useEffect(() => {
        const element = dialog.current;
        if (open && !element?.open) {
            element?.showModal();
        } else if (!open && element?.open) {
            element.close();
        }
    }, [open]);

    return (
        <dialog
            ref={dialog}
            data-testid='picture-viewer'
            aria-label={t('recipes.viewer.title', { name: recipeName })}
            // Escape closes the dialog itself; this tells the page.
            onClose={onClose}
            // Fills the screen; sideways finger moves are left to the swipe, pinching still zooms.
            className='m-none h-dvh max-h-dvh w-dvw max-w-dvw touch-pinch-zoom bg-black p-none select-none backdrop:bg-black'
        >
            {index !== null && (
                <ViewerContent
                    pictureIds={pictureIds}
                    recipeName={recipeName}
                    index={index}
                    onIndexChange={onIndexChange}
                    onClose={onClose}
                />
            )}
        </dialog>
    );
}

/** The open viewer's Picture and buttons, and the keys and swipes that move between Pictures. */
function ViewerContent({ pictureIds, recipeName, index, onIndexChange, onClose }: Readonly<PictureViewerProps & { index: number }>) {
    const { t } = useTranslation();
    const previous = useRef<HTMLButtonElement>(null);
    const next = useRef<HTMLButtonElement>(null);
    // Where a finger (or the mouse) went down, until it comes up.
    const swipeStart = useRef<{ pointerId: number; x: number; y: number } | null>(null);

    const previousIndex = stepTo(index, pictureIds.length, -1);
    const nextIndex = stepTo(index, pictureIds.length, 1);
    const [shown, ahead] = largeFilesToLoad(pictureIds, index);

    const step = (delta: -1 | 1) => {
        const target = stepTo(index, pictureIds.length, delta);
        if (target === null) {
            return;
        }
        onIndexChange(target);
        // A button disabled while it has focus would drop focus out of the viewer: it moves to the other one.
        if (stepTo(target, pictureIds.length, delta) === null) {
            (delta === 1 ? previous : next).current?.focus();
        }
    };

    const endSwipe = (event: PointerEvent<HTMLDivElement>) => {
        const start = swipeStart.current;
        if (start?.pointerId !== event.pointerId) {
            return;
        }
        swipeStart.current = null;
        const delta = swipeStep(event.clientX - start.x, event.clientY - start.y);
        if (delta !== null) {
            step(delta);
        }
    };

    return (
        // Keys reach it from anywhere in the viewer, as focus stays inside the dialog.
        <div
            role='presentation'
            onKeyDown={(event) => {
                const delta = keyStep(event.key);
                if (delta !== null) {
                    event.preventDefault();
                    step(delta);
                }
            }}
            onPointerDown={(event) => {
                swipeStart.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
            }}
            onPointerUp={endSwipe}
            onPointerCancel={() => {
                swipeStart.current = null;
            }}
            className='relative size-full'
        >
            <img
                data-testid='picture-viewer-image'
                src={shown}
                alt={t('recipes.detail.picture', { number: index + 1, name: recipeName })}
                draggable={false}
                className='size-full object-contain'
            />
            {/* The next Picture's large file, loaded ahead so moving on shows it at once. */}
            {ahead !== undefined && (
                <img
                    src={ahead}
                    alt=''
                    hidden
                />
            )}
            {/* Light on dark, as the page's transparent buttons would not show on the black viewer. Centred by a wrapper,
                not translated: the Button's own active:translate-y-px moves it 1 px when pressed. */}
            <div className='absolute inset-y-none left-md flex items-center'>
                <Button
                    ref={previous}
                    data-testid='picture-viewer-previous'
                    variant='secondary'
                    icon={ChevronLeftIcon}
                    showChildren={false}
                    disabled={previousIndex === null}
                    onClick={() => step(-1)}
                    additionalClassName='min-w-[40px] min-h-[40px]'
                >
                    {t('recipes.viewer.previous')}
                </Button>
            </div>
            <div className='absolute inset-y-none right-md flex items-center'>
                <Button
                    ref={next}
                    data-testid='picture-viewer-next'
                    variant='secondary'
                    icon={ChevronRightIcon}
                    showChildren={false}
                    disabled={nextIndex === null}
                    onClick={() => step(1)}
                    additionalClassName='min-w-[40px] min-h-[40px]'
                >
                    {t('recipes.viewer.next')}
                </Button>
            </div>
            <Button
                data-testid='picture-viewer-close'
                variant='secondary'
                icon={XMarkIcon}
                showChildren={false}
                onClick={onClose}
                additionalClassName='absolute right-md top-md min-w-[40px] min-h-[40px]'
            >
                {t('recipes.viewer.close')}
            </Button>
        </div>
    );
}
