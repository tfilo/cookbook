# Cookbook (Kuchárska kniha)

A family app for keeping and finding recipes: one's own, the family's and ones found online. Its user interface is Slovak.

## People and access

**User**:
A person who uses the app. Every **Active** **User** can see all **Recipes**.
_Avoid_: Account, member

**Role**:
The level of access a **User** has: **Admin**, **Creator** or **Viewer**.

**Admin** (administrátor):
A **User** who manages other **Users**, **Categories**, **Tags**, **Units** and **Unit groups**, and can change or delete any **Recipe**. The first **User** ever registered becomes an **Admin**.

**Creator** (tvorca):
A **User** who adds **Recipes** and can change or delete only their own, using the existing **Categories**, **Tags** and **Units**.
_Avoid_: Editor

**Viewer** (čitateľ):
A **User** who can only browse **Recipes**. An approved **Registration** starts as a **Viewer**.
_Avoid_: Reader, guest

**Registration**:
How a new person becomes a **User** on their own: they verify their email, choose a username and password, then wait for **Approval**.
_Avoid_: Sign-up

**Approval**:
An **Admin** accepting a newly registered **User**. Until then the **User** is **Pending**.

**Pending**:
The state of a **User** who has verified their email but is not yet approved.

**Active**:
The state of a **User** who can use the app.

**Disabled**:
The state of a **User** an **Admin** has turned off. Permanently deleting one keeps their **Recipes**, which move to that **Admin**.
_Avoid_: Blocked, banned

## Recipes

**Recipe** (recept):
Instructions for preparing a dish, owned by its **Author**. It has a name, **Sections** and one **Category**, and may have **Tags**, **Sources**, **Pictures** and **Related recipes**.

**Author** (Pridal):
The **User** who added a **Recipe**, whatever their **Role**.
_Avoid_: Creator, owner

**Editor** (Upravil):
The **User** who last changed a **Recipe**. Earlier ones are not kept.

**Section** (sekcia):
A part of a **Recipe**, such as preparing the meat or the gravy, with an optional name and at least one of: its own **Ingredients**, its own **Method**.
_Avoid_: Group, step

**Ingredient** (surovina):
One line of a **Section**: a name, a **Unit** and, when the **Unit** requires it, a quantity.

**Method** (postup):
Free text in a **Section** saying how to prepare its **Ingredients**. A **Recipe** has no **Method** of its own: steps for the whole dish, such as combining and serving, go in a **Section** without **Ingredients**.
_Avoid_: Steps, instructions

**Source** (zdroj):
Free text saying where a **Recipe** came from, often a web address.

**Related recipe** (súvisiaci recept):
Another **Recipe** that this one refers to, such as a side dish, and shows in full within it. The reference goes one way only.

**Picture** (obrázok):
A photo of a **Recipe**. **Pictures** are ordered, and the first is the cover.

**Pending upload**:
A **Picture** uploaded or rotated in the **Recipe** form but not yet saved with a **Recipe**; rotating makes a turned copy, and the original stays until the **Recipe** is saved. Only the **User** who uploaded or rotated it can see it or attach it; one not attached within 24 hours is deleted. Not to be confused with a **Pending** **User**.

**Bookmark** (záložka):
A **Recipe** a **User** keeps at hand for a short time, such as while cooking, to switch between a few of them quickly. It is private to that **User** and temporary, not a lasting list of favourites.
_Avoid_: Favourite, pin

**Servings** (počet porcií):
How many portions the **Ingredient** quantities make.

## Organising

**Category** (kategória):
The main kind of dish a **Recipe** is, such as Polievky or Dezerty.

**Tag** (značka):
A label for finding **Recipes**, such as Bezmäsité or Exotika. A **Recipe** can have many.
_Avoid_: Label, keyword

**Unit** (jednotka):
What an **Ingredient** is measured in, such as gram. It has a name, an abbreviation, a **Unit group** and says whether a quantity is required.

**Unit group** (kategória jednotiek):
A set of **Units** of one kind, such as Hmotnosť or Dĺžka. It only organises them; amounts are never converted.
_Avoid_: Unit category

## Display

**Compact cards** (kompaktné karty):
**Recipes** listed on a small screen as low cards with a small cover beside the name, instead of large ones with the cover on top. A **User** can turn them off in their profile.

## Notifications

**New recipes notification** (upozornenie na nové recepty):
A daily email to an **Active** **User** listing the **Recipes** other **Users** added in the past day. A **User** can turn it off in their profile.
_Avoid_: Digest, newsletter

## Backup

**Backup** (záloha):
A file holding every **Recipe** of every **Author**, with its **Pictures**, and all **Categories**, **Tags**, **Unit groups** and **Units**. It names **Authors** and **Editors** by email but holds no **Users** and no **Bookmarks**.

**Export** (export):
An **Admin** saving the whole cookbook into a **Backup**.

**Import** (import):
An **Admin** adding everything in a **Backup** to the cookbook. Every **Recipe** in it becomes a new one, and existing ones never change; either everything is imported or nothing is. A **Recipe** whose **Author** is not a **User** here goes to that **Admin**.
