# Backup format, version 1

A **Backup** is a ZIP file holding every **Recipe** of every **Author** with its **Pictures**, and all **Categories**, **Tags**, **Unit groups** and **Units**, used or not (the terms are in [GLOSSARY.md](../GLOSSARY.md)). The **Export** writes it. This document is the whole format: a **Backup** can be produced from it alone, without reading the code.

A **Backup** holds no **Users** beyond the email addresses of **Authors** and **Editors**, and no passwords, **Roles**, sessions, **Pending uploads** or **Bookmarks**.

## The ZIP

```
cookbook-backup-2026-12-23.zip
├── cookbook.json
└── pictures/
    ├── 0197c1d0-….webp
    └── …
```

Readers find entries by name: neither their order in the ZIP nor the name of the ZIP itself is part of the format. Entries may be compressed (deflate) or stored without compression.

## cookbook.json

`cookbook.json` is UTF-8 JSON:

```json
{
    "format": "cookbook-backup",
    "version": 1,
    "categories": ["Hlavné jedlá", "Polievky"],
    "tags": ["Exotika"],
    "unitGroups": [
        {
            "name": "Hmotnosť",
            "units": [{ "name": "Gram", "abbreviation": "g", "requiresQuantity": true }]
        }
    ],
    "recipes": [
        {
            "id": "0197c0a1-0000-7000-8000-000000000001",
            "name": "Guláš",
            "description": null,
            "servings": 4,
            "category": "Hlavné jedlá",
            "tags": ["Exotika"],
            "sources": ["https://example.com/gulas"],
            "sections": [
                {
                    "name": "Mäso",
                    "ingredients": [{ "name": "Hovädzie mäso", "unit": "Gram", "quantity": "500" }],
                    "method": "Mäso nakrájame."
                },
                { "name": null, "ingredients": [], "method": "Podávame s chlebom." }
            ],
            "pictures": ["pictures/0197c1d0-0000-7000-8000-000000000001.webp"],
            "relatedRecipes": [],
            "author": "jana@example.com",
            "createdAt": "2024-03-01T14:05:00",
            "editor": "jana@example.com",
            "updatedAt": "2024-03-02T09:00:00"
        }
    ]
}
```

Every field is required. A field that may be empty takes `null` and may not be left out. Fields not listed here are refused. Any list may be empty. No text may contain the NUL character (`\u0000`). `cookbook.json` may be at most 50 MB.

In this document, 1 MB is 1024 × 1024 bytes. Lengths count characters as Unicode code points, as the **Recipe** form does, so a simple emoji counts as one and a combined one as several.

### Top level

| Field        | Value                                                                    |
| ------------ | ------------------------------------------------------------------------ |
| `format`     | Always `"cookbook-backup"`                                               |
| `version`    | Always `1`. A changed format gets a new number                           |
| `categories` | Names of all **Categories**, each 1–50 characters after trimming         |
| `tags`       | Names of all **Tags**, each 1–50 characters after trimming               |
| `unitGroups` | All **Unit groups**: `name` (1–50 characters after trimming) and `units` |
| `recipes`    | All **Recipes**                                                          |

### Unit

| Field              | Value                          |
| ------------------ | ------------------------------ |
| `name`             | 1–50 characters after trimming |
| `abbreviation`     | 1–20 characters after trimming |
| `requiresQuantity` | `true` or `false`              |

### Recipe

| Field                    | Value                                                                                                                                                                               |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                     | A UUID, different for each **Recipe** in the file. It only links **Recipes** within the file; the **Import** does not keep it                                                       |
| `name`                   | 1–100 characters after trimming. Need not be unique                                                                                                                                 |
| `description`            | Up to 160 characters, or `null`                                                                                                                                                     |
| `servings`               | An integer from 1 to 100, or `null`                                                                                                                                                 |
| `category`               | The name of one of `categories`                                                                                                                                                     |
| `tags`                   | Names from `tags`, each at most once                                                                                                                                                |
| `sources`                | Up to 20 texts of 1–500 characters, in the order shown                                                                                                                              |
| `sections`               | Up to 20 **Sections**, in the order shown                                                                                                                                           |
| `pictures`               | Up to 20 paths of picture files in the ZIP, in the order shown; the first is the cover                                                                                              |
| `relatedRecipes`         | Up to 10 `id`s of other **Recipes** in the file, each at most once, in the order shown. Never the **Recipe's** own `id`                                                             |
| `author`, `editor`       | The email address of the **User**                                                                                                                                                   |
| `createdAt`, `updatedAt` | A real wall-clock date and time `YYYY-MM-DDTHH:mm:ss`: local time, without a time zone, from the year 1900 to 2100 ([ADR 0001](adr/0001-wall-clock-datetimes-without-time-zone.md)) |

### Section

| Field         | Value                                                |
| ------------- | ---------------------------------------------------- |
| `name`        | Up to 100 characters, or `null`                      |
| `ingredients` | Up to 50 **Ingredients**, in the order shown         |
| `method`      | Up to 10 000 characters, line breaks kept, or `null` |

A **Section** has at least one **Ingredient** or a **Method**. Steps for the whole dish are a last **Section** with `name: null` and no `ingredients`, as in the example.

### Ingredient

| Field      | Value                                                                                                                                                             |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`     | 1–100 characters after trimming                                                                                                                                   |
| `unit`     | The name of a **Unit** in one of `unitGroups`                                                                                                                     |
| `quantity` | A decimal string with a dot and up to 2 decimals, from `"0.01"` to `"99999.99"`, or `null`. `null` is allowed for any **Unit**, even one that requires a quantity |

`quantity` may be `null` for every **Unit** because an **Admin** can make a **Unit** require a quantity after **Recipes** already use it without one, and such a cookbook must still be restorable.

## Names

Names of **Categories**, **Tags**, **Unit groups** and **Units** are compared regardless of letter case. No two in the same list are equal, and **Unit** names are unique across all **Unit groups**.

## Picture files

A path is `pictures/` followed by one file name of `a-z`, `A-Z`, `0-9`, `.`, `_` and `-`, with no subfolders. Each file belongs to exactly one **Recipe**. It is a JPEG, PNG, WebP or HEIC picture, as for an upload: up to 10 MB and 64 megapixels. The **Export** always writes WebP.

## What the Export writes

An **Export** follows everything above, and also:

- Names come in Slovak alphabetical order: **Categories**, **Tags**, **Unit groups**, the **Units** in each group and the **Tags** of each **Recipe**. **Recipes** come by `createdAt`, then by `id`.
- A **Recipe's** `id` is its database id, and its picture files are `pictures/<picture id>.webp`, at most 2048 pixels on the longer side.
- Pictures are stored without compression, and `cookbook.json` is compressed and comes last.
- A **Picture** whose file is missing on the server is left out of both the ZIP and its **Recipe's** `pictures`.
- A failure while the ZIP is being sent breaks the download off, so an incomplete file has no ZIP directory at its end and cannot be opened.

A producer other than the **Export** need not follow this section.

## What the Import does

An **Admin** imports a **Backup** of at most `BACKUP_MAX_MB`, both as a ZIP and unpacked. Either everything in it is added to the cookbook, or nothing is.

- Every rule above is checked first. When any is broken, nothing is imported and every problem found is listed with its place in the file. What `cookbook.json` refers to is checked only once each field in it is right, and the picture files only once all of `cookbook.json` is.
- Entries of the ZIP other than `cookbook.json` and the files under `pictures/` are ignored, such as folders and the `__MACOSX` folder macOS adds. A file under `pictures/` that no **Recipe** names is refused, so that no picture is lost silently.
- Every **Recipe** becomes a new one with a new `id`, even when one with the same name or `id` exists. Existing **Recipes** never change. Importing the same file again adds everything again.
- `createdAt` and `updatedAt` are kept, so old **Recipes** are not announced in the New recipes notification.
- `author` and `editor` are matched by email, regardless of letter case, to a **User** of any **Role** and state. When nobody has the email, the importing **Admin** takes that place, and the result lists the email. No **User** is ever created.
- **Categories**, **Tags**, **Unit groups** and **Units** are matched by name, regardless of letter case. A match is used as it is in the app: a **Unit** keeps its abbreviation, its **Unit group** and its `requiresQuantity`, whatever the file says. Those with no match are added, used or not.
- Each picture is processed like an upload: turned upright, scaled down, stripped of its metadata and stored as WebP.
