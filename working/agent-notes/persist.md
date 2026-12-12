# persist agent notes

- Files: src/persist/{db,schema,session}.js, tests/persist.test.js. 11 tests pass, eslint clean.
- Poster records also carry `version` (not in the brief) so posters migrate independently.
- saveSession/savePoster are debounced (300 ms) through a default saver; call flushAll() on hide.
- Session record stored in `meta` under key `session`; corruption backups in `kv` as `corrupt-backup-<ms>`.
- Bad poster alone: dropped + backed up, session kept, status 'recovered-from-corruption'.
