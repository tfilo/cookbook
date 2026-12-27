import { ChevronLeftIcon, ChevronRightIcon, XMarkIcon } from '@heroicons/react/16/solid';
import { Button, type Icon } from '@tfilo/tope-ui';
import { useEffect, useRef, useState, type TouchEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { keyStep, largeFilesToLoad, stepTo, swipeStep, type Step } from './picture-lightbox-navigation';
import { pictureUrl } from './pictures.schema';

type PictureLightboxProps = {
    pictureIds: readonly string[];
    /** The dialog's accessible name. */
    title: string;
    /** Each Picture's accessible name, in the order of `pictureIds`. */
    pictureNames: readonly string[];
    /** The Picture shown, or null while the lightbox is closed. */
    index: number | null;
    onIndexChange: (index: number) => void;
    /** Called once when the lightbox has closed, by Escape or its close button. */
    onClose: () => void;
};

/**
 * A Recipe's Pictures full screen, one at a time in their large size, in a modal dialog: the page behind it is inert and
 * focus stays inside. Previous and next buttons, ArrowLeft and ArrowRight, and swiping move between them, going round
 * from the last to the first and back; Escape and the close button close it. It loads only the large file of the
 * Picture shown and, ahead, of the next one. Until a large file has loaded, the Picture's small one is shown.
 *
 * A native dialog rather than tope-ui's Modal, which has a title, a confirm button and a width limit.
 */
export function PictureLightbox({ pictureIds, title, pictureNames, index, onIndexChange, onClose }: Readonly<PictureLightboxProps>) {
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
            data-testid='picture-lightbox'
            aria-label={title}
            // The only way the page hears of closing, after the dialog has closed and the page is no longer inert.
            onClose={onClose}
            className='m-none h-dvh max-h-dvh w-dvw max-w-dvw bg-black p-none select-none backdrop:bg-black print:hidden'
        >
            {index !== null && (
                <LightboxContent
                    pictureIds={pictureIds}
                    pictureNames={pictureNames}
                    index={index}
                    onIndexChange={onIndexChange}
                    onCloseClick={() => dialog.current?.close()}
                />
            )}
        </dialog>
    );
}

type LightboxContentProps = Omit<PictureLightboxProps, 'title' | 'index' | 'onClose'> & { index: number; onCloseClick: () => void };

/** The open lightbox's Picture and buttons, and the keys and swipes that move between Pictures. */
function LightboxContent({ pictureIds, pictureNames, index, onIndexChange, onCloseClick }: Readonly<LightboxContentProps>) {
    const { t } = useTranslation();
    // Where the one finger on the screen went down; null once a second finger joins (a pinch, not a swipe).
    const swipeStart = useRef<{ x: number; y: number } | null>(null);

    const targetOf = (delta: Step) => stepTo(index, pictureIds.length, delta);
    const [shown, ahead] = largeFilesToLoad(pictureIds, index);
    // The large file last loaded in full; the shown one is hidden until it is this one.
    const [loaded, setLoaded] = useState<string | null>(null);

    const step = (delta: Step) => {
        const target = targetOf(delta);
        if (target === null) {
            return;
        }
        onIndexChange(target);
    };

    // On the document, so the keys work wherever focus is, also after a click on the Picture.
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            const delta = keyStep(event.key);
            if (delta !== null) {
                event.preventDefault();
                step(delta);
            }
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    });

    const endSwipe = (event: TouchEvent) => {
        const start = swipeStart.current;
        swipeStart.current = null;
        const touch = event.changedTouches[0];
        // A zoomed-in screen moves the Picture under the finger instead.
        if (start === null || event.touches.length > 0 || touch === undefined || (window.visualViewport?.scale ?? 1) > 1) {
            return;
        }
        const delta = swipeStep(touch.clientX - start.x, touch.clientY - start.y);
        if (delta !== null) {
            step(delta);
        }
    };

    return (
        <div
            onTouchStart={(event) => {
                const touch = event.touches[0];
                swipeStart.current = event.touches.length === 1 && touch ? { x: touch.clientX, y: touch.clientY } : null;
            }}
            onTouchEnd={endSwipe}
            onTouchCancel={() => {
                swipeStart.current = null;
            }}
            className='relative size-full'
        >
            {/* The small file, usually loaded by the gallery already, seen until the large one has loaded in full. */}
            <img
                key={pictureIds[index]}
                data-testid='picture-lightbox-placeholder'
                src={pictureUrl(pictureIds[index], 'small')}
                alt=''
                draggable={false}
                className='absolute inset-none size-full object-contain'
            />
            <img
                // A new element per Picture, so the last one is not left on screen while the next loads.
                key={shown}
                data-testid='picture-lightbox-image'
                src={shown}
                alt={pictureNames[index]}
                draggable={false}
                onLoad={() => setLoaded(shown)}
                // Transparent while it loads, as the browser would draw it line by line over the small one. Not
                // `invisible`, which would hide its name from screen readers too.
                className={`relative size-full object-contain ${loaded === shown ? '' : 'opacity-0'}`}
            />
            {/* The next Picture's large file, loaded ahead so moving on shows it at once. */}
            {ahead !== undefined && (
                <img
                    src={ahead}
                    alt=''
                    hidden
                />
            )}
            <div className='absolute inset-y-none left-md flex items-center'>
                <LightboxButton
                    testId='picture-lightbox-previous'
                    icon={ChevronLeftIcon}
                    label={t('recipes.lightbox.previous')}
                    disabled={targetOf(-1) === null}
                    onClick={() => step(-1)}
                />
            </div>
            <div className='absolute inset-y-none right-md flex items-center'>
                <LightboxButton
                    testId='picture-lightbox-next'
                    icon={ChevronRightIcon}
                    label={t('recipes.lightbox.next')}
                    disabled={targetOf(1) === null}
                    onClick={() => step(1)}
                />
            </div>
            <div className='absolute top-md right-md'>
                <LightboxButton
                    testId='picture-lightbox-close'
                    icon={XMarkIcon}
                    label={t('recipes.lightbox.close')}
                    onClick={onCloseClick}
                />
            </div>
        </div>
    );
}

type LightboxButtonProps = {
    testId: string;
    icon: Icon;
    label: string;
    disabled?: boolean;
    onClick: () => void;
};

/**
 * An icon-only button of the lightbox. Light on dark, as the page's transparent buttons would not show on the black
 * lightbox; placed by a wrapper, not translated, as the Button's own active:translate-y-px moves it 1 px when pressed.
 */
function LightboxButton({ testId, icon, label, disabled, onClick }: Readonly<LightboxButtonProps>) {
    return (
        <Button
            data-testid={testId}
            variant='secondary'
            icon={icon}
            showChildren={false}
            disabled={disabled}
            onClick={onClick}
            additionalClassName='min-h-[40px] min-w-[40px]'
        >
            {label}
        </Button>
    );
}
