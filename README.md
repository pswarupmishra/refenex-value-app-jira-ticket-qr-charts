# RefEnEx Value Realization App

React + Node/Express + SQLite dashboard for tracking value generated from technical initiatives.

## New in this version

- Settings page for maintaining dropdown master data
- Value Group master data
- Every initiative is mapped to one Value Group
- Manual initiative entry reads dropdowns from SQLite masters
- Dashboard includes Value by Value Group

## Run on Mac

```bash
npm run install:all
npm run seed
npm run dev
```

Open:

```text
http://localhost:5173
```

Backend API:

```text
http://localhost:4000/api/dashboard
http://localhost:4000/api/settings
```

## Important

Run `npm run seed` once after extracting this version because the SQLite schema now includes `value_groups` and `master_data` tables.

## Main pages

- Overview: dashboard + manual entry form
- Settings: master data maintenance for value groups and dropdowns

## SQLite database

The DB file is created here:

```text
server/refenex.db
```
