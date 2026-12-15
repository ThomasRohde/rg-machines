# Studio Audio · design record

The Windows desktop and CLI share one offline synthesis worker. The existing workshop reader owns file validation. The visual renderer retains its own compatibility checks.

## Why this design

Keep the wire format private between a validated TypeScript reader and an independent offline CPU worker. JSON carries the acoustic score and routing, with bounded binary Float32 poses alongside it. No solver, browser, GPU or frame clock in the worker. Use full-take synthesis before sample slicing so that decay, mix gain and ambience survive edits. Preserve the embedded mix verbatim and use a separate cache for the optional Studio soundtrack. Keep all sound sources procedural and deterministic.

Contact excitation, ringing and the acoustic space can evolve independently. Long contacts need a continuous driving signal with coherent micro-impacts. The stored roll strength is mass times the lower of rim and horizontal speed. Measured events are already grouped by the solver at body level, so a second broad restriction by part ID would lose real domino hits. Use measured motion and sparsely sampled contacts together. Avoid solving unrecorded contacts from scratch.

## Research notes

- [van den Doel and Pai, Modal Synthesis for Vibrating Objects](https://www.persianney.com/kvdoelcsubc/publications/modalpaper.pdf) and [Phya](https://link.springer.com/article/10.1155/2010/137878) motivate separating an impact force, material response, spatial strike weights and sustained contacts.
- [Lee, Depalle and Scavone, rolling source/filter model](https://dafx10.iem.at/program/104.html), [MIT scraping and rolling examples](https://mcdermottlab.mit.edu/scraping_rolling.html) and [DAFx paper](https://www.dafx.de/paper-archive/2010/DAFx10/LeeDepalleScavone_DAFx10_P104.pdf) inform speed-dependent roughness and damped modes.
- [Sound Design Toolkit](https://skat-vg.github.io/SDT/) and [STK instruments](https://chuck.stanford.edu/doc/reference/ugens-stk.html) provide points of comparison for friction, machinery, bubbles, airflow, struck instruments and stochastic populations. No implementation or recordings copied.
- [Image source rooms](https://pyroomacoustics.readthedocs.io/en/stable/pyroomacoustics.room.html) and [Schlecht, FDN Toolbox](https://dafx.de/paper-archive/2020/proceedings/papers/DAFx2020_paper_53.pdf) suggest low-order geometric reflections feeding a dense orthogonally mixed reverberator with frequency-dependent losses. Full room measurement, convolution assets and wave tracing aren't prerequisites.
- [ITU-R BS.1770-5](https://www.itu.int/dms_pubrec/itu-r/rec/bs/R-REC-BS.1770-5-202311-I%21%21PDF-E.pdf) informs gated programme loudness and interpolated peaks. Cross-check using independent FFmpeg measurements. Loudness matching belongs to comparisons, preserve dynamic contrast in delivery.
