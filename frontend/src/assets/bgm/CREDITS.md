# Background music credits

One looping track per `CampusPhase` (`src/data/campusAmbience.ts`). All four are instrumental songs generated with [Suno](https://suno.com) (model `v6-mini`) on 2026-11-29 from the team's Suno account. The day track is an original generation; the other three are Suno covers of it, so they share its key (C major) and tempo (about 104 BPM).

The committed files are loops cut by `scripts/bgm/cut-loops.py` from the raw MP3 downloads (kept in the git-ignored `soundfiles/bgm/`). Each loop is a whole number of bars between downbeats from Suno's beat analysis, with a one-beat crossfade baked into its head, padding on both sides, and gain set to −23 LUFS. `loops.json` gives the loop points in each file.

## License

**Not cleared for commercial use.** The songs were made on Suno's free plan. Suno's help center says: "If you are using the free version of Suno (our Basic tier), we retain ownership of the songs you generate, but you are allowed to use those songs for non-commercial purposes" ([Does Suno own the music I make?](https://help.suno.com/en/articles/2416769), read 2026-11-29). It defines non-commercial use as songs "that you are not allowed to monetize" ([What is non-commercial use?](https://help.suno.com/en/articles/9602241)). Neither page addresses games or in-app purchases. Before these tracks ship in a service that takes payments, confirm the terms with Suno or replace them with tracks generated on a paid plan.

| File | Phase | Suno clip | Source loop (s) | Bars |
| --- | --- | --- | --- | --- |
| dawn.mp3 | dawn | [6d61afd3-7e51-4312-b4f4-070103f7cd8d](https://suno.com/song/6d61afd3-7e51-4312-b4f4-070103f7cd8d) | 16.716–135.623 | 52 |
| day.mp3 | day | [1f8b2892-6749-4a1e-84f5-e762536c433d](https://suno.com/song/1f8b2892-6749-4a1e-84f5-e762536c433d) | 14.419–142.430 | 56 |
| dusk.mp3 | dusk | [0c16ea4e-a5ab-43ed-a4b5-773d97e6f678](https://suno.com/song/0c16ea4e-a5ab-43ed-a4b5-773d97e6f678) | 12.119–167.720 | 68 |
| night.mp3 | night | [4467197b-bcde-4c96-bcab-5315254a8bd9](https://suno.com/song/4467197b-bcde-4c96-bcab-5315254a8bd9) | 14.701–143.615 | 56 |
