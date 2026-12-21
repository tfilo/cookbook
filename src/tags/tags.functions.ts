// Server functions for the Admin's Značky page. Each one resolves the session, validates its input with the shared
// schema, calls the services that manage Tags, and turns a refused operation into an error code that the page
// translates. Their bodies run only on the server.
import { createServerFn } from '@tanstack/react-start';
import { toResult, type ActionResult } from '../action-result';
import { requireSessionUser } from '../auth/session-cookie.server';
import { TagsError, TagsErrorCode, isTagsError } from './tags.errors';
import { tagIdSchema, createTagSchema, renameTagSchema } from './tags.schema';
import { createTag, deleteTag, listTags, renameTag, type TagListItem } from './tags.server';

/** The outcome of an action on Tags: its value, or why it was refused. */
export type TagsResult<T> = ActionResult<T, TagsErrorCode>;

/** The logged-in User acting on Tags. Without a session the request is refused like any non-Admin's. */
const requireActor = () => requireSessionUser(() => new TagsError(TagsErrorCode.FORBIDDEN));

export const listTagsFn = createServerFn({ method: 'GET' }).handler((): Promise<TagsResult<TagListItem[]>> =>
    toResult(isTagsError, async () => listTags(await requireActor()))
);

export const createTagFn = createServerFn({ method: 'POST' })
    .validator(createTagSchema)
    .handler(({ data }): Promise<TagsResult<TagListItem>> => toResult(isTagsError, async () => createTag(await requireActor(), data)));

export const renameTagFn = createServerFn({ method: 'POST' })
    .validator(renameTagSchema)
    .handler(({ data }): Promise<TagsResult<void>> => toResult(isTagsError, async () => renameTag(await requireActor(), data)));

export const deleteTagFn = createServerFn({ method: 'POST' })
    .validator(tagIdSchema)
    .handler(({ data }): Promise<TagsResult<void>> => toResult(isTagsError, async () => deleteTag(await requireActor(), data.tagId)));
