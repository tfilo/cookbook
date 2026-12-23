import { ArrowUturnLeftIcon, ArrowUturnRightIcon, TrashIcon } from '@heroicons/react/16/solid';
import { Button, Column, Grid, Notice, useAppForm } from '@tfilo/tope-ui';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SortableHandle } from '../components/sortable/sortable-handle';
import { SortableList } from '../components/sortable/sortable-list';
import { showToast } from '../components/toast';
import { runAction } from '../run-action';
import { uploadPicture } from './picture-upload';
import { PICTURE_ACCEPT, pictureFileRefusal, PICTURES_MAX, pictureUrl, type PictureTurn } from './pictures.schema';
import { recipeErrorKey } from './recipes.errors';
import { rotatePictureFn } from './recipes.functions';

/** The test id of the toast that says a picture was not added. */
const NOT_ADDED_TEST_ID = 'recipe-pictures-error';

/** A Picture the User rotated: the one first shown, and the turned copy of it the form holds now. */
type Rotated = { originalId: string; currentId: string; degrees: 0 | PictureTurn };

type RecipePicturesProps = Readonly<{
    /** The ids of the Recipe's Pictures as the form holds them: its own and pending uploads, the cover first. */
    pictureIds: readonly string[];
    /** The ids the form holds now, read when an upload or a rotation finishes. */
    currentIds: () => readonly string[];
    onAdd: (pictureId: string) => void;
    onMove: (from: number, to: number) => void;
    onRemove: (index: number) => void;
    /** Puts the Picture `pictureId`, a turned copy, in the place of the one at `index`. */
    onReplace: (index: number, pictureId: string) => void;
    /** Called with how many pictures are still being uploaded or rotated, each time that changes. */
    onPending: (count: number) => void;
}>;

/**
 * The Pictures of a Recipe in its form: each shown small, reordered by dragging its handle or with the arrow keys, and
 * rotated or removed with its buttons. Picked pictures are uploaded at once, one request each, one after another, and added in the
 * order picked as they finish; saving the Recipe attaches them. A picture that is refused is reported in a toast, with
 * its name. Rotating replaces a Picture with a turned copy, also attached by saving: leaving the form without saving
 * keeps the Recipe's Pictures as they were.
 */
export function RecipePictures({ pictureIds, currentIds, onAdd, onMove, onRemove, onReplace, onPending }: RecipePicturesProps) {
    const { t } = useTranslation();
    const [uploading, setUploading] = useState(0);
    /** Pictures picked but not yet added or refused; read when the next ones are picked, before rendering again. */
    const inFlight = useRef(0);
    /** The uploads run one at a time: decoding a HEIC photo takes a lot of the server's memory (ADR 0003). */
    const queue = useRef<Promise<void>>(Promise.resolve());

    /** The rotations run one at a time, apart from the uploads, so a second click turns the result of the first. */
    const rotations = useRef<Promise<void>>(Promise.resolve());
    const rotating = useRef(0);
    /** What was rotated, by the id of every Picture shown for it, so each turn is made from the original. */
    const rotated = useRef(new Map<string, Rotated>());

    const changeUploading = (change: number) => {
        inFlight.current += change;
        setUploading(inFlight.current);
        onPending(inFlight.current + rotating.current);
    };

    const changeRotating = (change: number) => {
        rotating.current += change;
        onPending(inFlight.current + rotating.current);
    };

    const notAdded = (file: File, reason: string) =>
        showToast('error', t('recipes.fields.pictureNotUploaded', { name: file.name, reason }), { testId: NOT_ADDED_TEST_ID });

    const tooMany = (file: File) =>
        showToast('error', t('recipes.fields.tooManyPictures', { max: PICTURES_MAX, name: file.name }), { testId: NOT_ADDED_TEST_ID });

    const upload = async (file: File) => {
        const refusal = pictureFileRefusal(file);
        if (refusal !== null) {
            notAdded(file, t(recipeErrorKey(refusal)));
            return;
        }
        const result = await runAction(() => uploadPicture(file));
        if (!result.ok) {
            notAdded(file, t(recipeErrorKey(result.error)));
            return;
        }
        // Pictures removed meanwhile may have made room; ones added meanwhile may have filled it.
        if (currentIds().length >= PICTURES_MAX) {
            tooMany(file);
            return;
        }
        onAdd(result.value.id);
    };

    const add = (files: readonly File[]) => {
        // Pictures beyond the limit, counting those still uploading, are refused at once rather than uploaded in vain.
        const room = Math.max(0, PICTURES_MAX - currentIds().length - inFlight.current);
        files.slice(room).forEach(tooMany);
        for (const file of files.slice(0, room)) {
            changeUploading(1);
            queue.current = queue.current.then(() => upload(file).finally(() => changeUploading(-1)));
        }
    };

    /** Turns the Picture by `turn` more. A copy made from a copy would lose quality each time, so none is. */
    const turnPicture = async (picture: Rotated, turn: PictureTurn) => {
        // Removed while an earlier rotation ran.
        if (!currentIds().includes(picture.currentId)) {
            return;
        }
        const degrees = ((picture.degrees + turn) % 360) as Rotated['degrees'];
        let turnedId = picture.originalId;
        if (degrees !== 0) {
            const result = await runAction(() => rotatePictureFn({ data: { pictureId: picture.originalId, degrees } }));
            if (!result.ok) {
                showToast('error', t('recipes.fields.pictureNotRotated', { reason: t(recipeErrorKey(result.error)) }), {
                    testId: 'recipe-pictures-rotate-error'
                });
                return;
            }
            turnedId = result.value.id;
        }
        // Moved or removed meanwhile.
        const index = currentIds().indexOf(picture.currentId);
        if (index === -1) {
            return;
        }
        picture.currentId = turnedId;
        picture.degrees = degrees;
        rotated.current.set(turnedId, picture);
        onReplace(index, turnedId);
    };

    const rotate = (pictureId: string, turn: PictureTurn) => {
        const picture = rotated.current.get(pictureId) ?? { originalId: pictureId, currentId: pictureId, degrees: 0 };
        rotated.current.set(pictureId, picture);
        changeRotating(1);
        rotations.current = rotations.current.then(() => turnPicture(picture, turn).finally(() => changeRotating(-1)));
    };

    // The file picker submits itself as soon as files are picked: its onSubmit hands them on to be uploaded and empties
    // it again. Each refusal names its file in a toast, since the picker is already empty and one pick may bring several.
    const picker = useAppForm({
        defaultValues: { files: [] as File[] },
        onSubmit: ({ value, formApi }) => {
            add(value.files);
            formApi.reset();
        }
    });

    return (
        <>
            {pictureIds.length > 0 && (
                <div className='grid grid-cols-2 gap-xl tablet:grid-cols-4'>
                    <SortableList
                        count={pictureIds.length}
                        onMove={onMove}
                        announcement={(_, to) => t('recipes.fields.pictureMoved', { position: to + 1, count: pictureIds.length })}
                        instructions={t('recipes.fields.movePictureInstructions')}
                        data-testid='recipe-picture-moved'
                    >
                        {(index, sortable) => {
                            const number = index + 1;
                            return (
                                <div
                                    {...sortable.item}
                                    data-testid={`recipe-picture-${index}`}
                                    data-picture-id={pictureIds[index]}
                                    className={`flex flex-col gap-sm ${sortable.item['data-sortable-dragging'] ? 'rounded-md bg-white shadow-lg' : ''}`}
                                >
                                    <div className='relative'>
                                        <img
                                            src={pictureUrl(pictureIds[index], 'small')}
                                            alt={t('recipes.fields.picture', { number })}
                                            className='aspect-4/3 w-full rounded-md object-cover'
                                            draggable={false}
                                        />
                                        {index === 0 && (
                                            <span className='absolute top-sm left-sm rounded-md bg-white px-sm text-sm text-secondary'>
                                                {t('recipes.fields.cover')}
                                            </span>
                                        )}
                                    </div>
                                    <div className='flex items-center justify-between'>
                                        <SortableHandle
                                            handle={sortable.handle}
                                            data-testid={`recipe-picture-${index}-handle`}
                                            label={t('recipes.fields.movePicture', { number })}
                                        />
                                        <Button
                                            data-testid={`recipe-picture-${index}-rotate-left`}
                                            icon={ArrowUturnLeftIcon}
                                            variant='transparent'
                                            showChildren={false}
                                            onClick={() => rotate(pictureIds[index], 270)}
                                        >
                                            {t('recipes.fields.rotatePictureLeft', { number })}
                                        </Button>
                                        <Button
                                            data-testid={`recipe-picture-${index}-rotate-right`}
                                            icon={ArrowUturnRightIcon}
                                            variant='transparent'
                                            showChildren={false}
                                            onClick={() => rotate(pictureIds[index], 90)}
                                        >
                                            {t('recipes.fields.rotatePictureRight', { number })}
                                        </Button>
                                        <Button
                                            data-testid={`recipe-picture-${index}-remove`}
                                            icon={TrashIcon}
                                            variant='transparent'
                                            showChildren={false}
                                            onClick={() => onRemove(index)}
                                        >
                                            {t('recipes.fields.removePicture', { number })}
                                        </Button>
                                    </div>
                                </div>
                            );
                        }}
                    </SortableList>
                </div>
            )}
            <Grid maxRows={1}>
                <Column>
                    <picker.AppField
                        name='files'
                        listeners={{
                            onChange: ({ value }) => {
                                if (value.length > 0) {
                                    void picker.handleSubmit();
                                }
                            }
                        }}
                    >
                        {(field) => (
                            <field.FileInput
                                data-testid='recipe-pictures-file'
                                label={t('recipes.fields.addPictures')}
                                hint={t('recipes.fields.picturesHint')}
                                accept={PICTURE_ACCEPT}
                                multiple
                                disabled={pictureIds.length + uploading >= PICTURES_MAX}
                            />
                        )}
                    </picker.AppField>
                </Column>
            </Grid>
            {uploading > 0 && (
                <Notice data-testid='recipe-pictures-uploading'>{t('recipes.fields.uploading', { count: uploading })}</Notice>
            )}
        </>
    );
}
