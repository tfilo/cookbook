import { TrashIcon } from '@heroicons/react/16/solid';
import { Button, Column, Grid, Notice, useAppForm } from '@tfilo/tope-ui';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SortableHandle } from '../components/sortable/sortable-handle';
import { SortableList } from '../components/sortable/sortable-list';
import { showToast } from '../components/toast';
import { runAction } from '../run-action';
import { PICTURE_ACCEPT, pictureFileRefusal, PICTURES_MAX, pictureUrl } from './pictures.schema';
import { recipeErrorKey } from './recipes.errors';
import { uploadPictureFn } from './recipes.functions';

/** The test id of the toast that says a picture was not added. */
const NOT_ADDED_TEST_ID = 'recipe-pictures-error';

type RecipePicturesProps = Readonly<{
    /** The ids of the Recipe's Pictures as the form holds them: its own and pending uploads, the cover first. */
    pictureIds: readonly string[];
    /** How many Pictures the form holds now, read when an upload finishes. */
    currentCount: () => number;
    onAdd: (pictureId: string) => void;
    onMove: (from: number, to: number) => void;
    onRemove: (index: number) => void;
    /** Called with how many pictures are still being uploaded, each time that changes. */
    onUploading: (count: number) => void;
}>;

/**
 * The Pictures of a Recipe in its form: each shown small, reordered by dragging its handle or with the arrow keys, and
 * removed with its button. Picked pictures are uploaded at once, one request each, one after another, and added in the
 * order picked as they finish; saving the Recipe attaches them. A picture that is refused is reported in a toast, with
 * its name.
 */
export function RecipePictures({ pictureIds, currentCount, onAdd, onMove, onRemove, onUploading }: RecipePicturesProps) {
    const { t } = useTranslation();
    const [uploading, setUploading] = useState(0);
    /** Pictures picked but not yet added or refused; read when the next ones are picked, before rendering again. */
    const inFlight = useRef(0);
    /** The uploads run one at a time: decoding a HEIC photo takes a lot of the server's memory (ADR 0003). */
    const queue = useRef<Promise<void>>(Promise.resolve());

    const changeUploading = (change: number) => {
        inFlight.current += change;
        setUploading(inFlight.current);
        onUploading(inFlight.current);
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
        const body = new FormData();
        body.append('picture', file);
        const result = await runAction(() => uploadPictureFn({ data: body }));
        if (!result.ok) {
            notAdded(file, t(recipeErrorKey(result.error)));
            return;
        }
        // Pictures removed meanwhile may have made room; ones added meanwhile may have filled it.
        if (currentCount() >= PICTURES_MAX) {
            tooMany(file);
            return;
        }
        onAdd(result.value.id);
    };

    const add = (files: readonly File[]) => {
        // Pictures beyond the limit, counting those still uploading, are refused at once rather than uploaded in vain.
        const room = Math.max(0, PICTURES_MAX - currentCount() - inFlight.current);
        files.slice(room).forEach(tooMany);
        for (const file of files.slice(0, room)) {
            changeUploading(1);
            queue.current = queue.current.then(() => upload(file).finally(() => changeUploading(-1)));
        }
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
                                    <img
                                        src={pictureUrl(pictureIds[index], 'small')}
                                        alt={t('recipes.fields.picture', { number })}
                                        className='aspect-4/3 w-full rounded-md object-cover'
                                        draggable={false}
                                    />
                                    <div className='flex items-center justify-between gap-md'>
                                        <SortableHandle
                                            handle={sortable.handle}
                                            data-testid={`recipe-picture-${index}-handle`}
                                            label={t('recipes.fields.movePicture', { number })}
                                        />
                                        {index === 0 && <span className='text-sm text-secondary'>{t('recipes.fields.cover')}</span>}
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
                                accept={PICTURE_ACCEPT}
                                multiple
                                disabled={pictureIds.length + uploading >= PICTURES_MAX}
                            />
                        )}
                    </picker.AppField>
                    <p className='text-sm text-secondary'>{t('recipes.fields.picturesHint')}</p>
                </Column>
            </Grid>
            {uploading > 0 && (
                <Notice data-testid='recipe-pictures-uploading'>{t('recipes.fields.uploading', { count: uploading })}</Notice>
            )}
        </>
    );
}
