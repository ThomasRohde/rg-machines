# Studio Audio · listening notes

These comparisons use the same recorded inputs. The listening tools delivered excerpts downmixed to mono at 24 kHz. This reveals rhythm, tone, discontinuities and balance. Stereo width and full-band timbre need a separate headphone or loudspeaker audition. Metrics are cross-checks, never judgments of realism.

Run `python scripts/studio-analysis.py <folder-of-slug-wavs> --sheet` with NumPy, SciPy and Pillow to measure crest, DC, 4× interpolated peaks, stereo correlation, spectral bands, edge jumps and repeated active windows. The optional `--reference` WAV is for evaluation only.

## Baseline and pass 1

The initial long ramp was smooth and hissy, the funnel had a fixed resonant pitch and the locomotive had too much continuous friction. Transient-heavy dominoes rang on too clearly. The spray dominated the water, the whistle masked rotor noise and soft bell returns were nearly as loud as the first strike.

- Compared with [LiezelDippenaar's marble recording on Freesound](https://freesound.org/people/LiezelDippenaar/sounds/707545/) (CC0, preview SHA-256 `a748e54534a3cefea4239d3699e9ee347b2f356779ff97384a6e91a2507cdb96`). Local evaluation only. Nothing from this recording is in the synthesizer or any delivered mix. Different objects, microphone and room make it a guide to texture, not a spectral target. In a rolling section, the reference had audible fluctuations and about 67% of its energy between 600 and 1500 Hz. The initial ramp had only 1–2% there.
- Added moving weights on short contact-patch resonances, irregular load, small excursions with wheel rotation, reduced high hiss. Accelerating glass and steel now have a more distinct rolling texture. The 600–1500 Hz fraction rose to 30.64% and 26.42% in the same sections. The strongest 23 Hz bin of the funnel fell from 28.6% to 7.8%. Its changing orbit is more apparent.
- Shortened exposed resonances on small solid impacts. Reduced sustained friction and brought out wheel motion. The toy has clearer rhythmic clacks but still has a mechanical regularity. See [flow, whistle and pendulum results](SPECIAL.md).
- **Decision** — keep the new contact and specialized voices. The fast loop is too heavy, the straight ramp remains dark and the rounding of repeated tiles can be heard. In Across the Room several last-row domino contacts occur together at 24.7875 s. Just four samples above −6 dB hold the entire mix to −42.9 LUFS (also confirmed with FFmpeg). These justify a second, bounded pass.

## Pass 2

A single programme gain is now supported by a stereo-linked look-ahead envelope only on isolated over-threshold peaks. Short 4 ms approaches and 36 ms returns preserve alignment. A separate interpolated peak test protects delivery. Also identify the nearest two physical domino tiles on a same-row impact. Move the rolling emphasis toward local bending, reduce the high-speed load and ease back the periodic modulation.

- Across the Room rose from −42.9 to −30.2 LUFS with a reconstructed peak of −1.8 dB. The accelerating marble is clearer and the late domino cascade still stands out. Breakfast Bell rose from −28.7 to −22.5 LUFS. A hard boost ceiling deliberately leaves some sparse recordings quieter.
- Glass and steel on the long slopes moved to 47.64% and 45.64% in the 600–1500 Hz band. Their contact sections have centroids of 862 and 748 Hz. The loop is less bass-heavy, with distinct changes of surface and orbit. These examples still have more low-mid rumble than the reference.
- Heard the same drops, Toy Shop ending and pendulum dry and with the room. The reflections are particularly audible in the gaps after the short landings. The sustained bell changes more subtly. Keep the existing room balance.
- **Decision** — keep the changes. Restrict the third and last pass to the exposed chime (an almost pure 880 Hz tone dominates Rolling Chime, and the 990 Hz bar can be mistaken for a second whistle in A Gust of Wind) and the very bright loaded spring contact at 16.7 and 129.2 ms. Leave the other voices alone.

## Pass 3 · final

Reduced the nearly pure tone of exposed chime strikes with a soft paired resonance and short bending and edge modes. The 880 Hz region in Rolling Chime fell from 97% to 77% of early power, with a clearer physical attack. The second tone in A Gust of Wind now has a more distinct bar onset. See [measurements](SPECIAL.md). Retained authored pitch and timing.

A supported coil now loses more vibration to its load at contact. Kept the separate, lower helical recoil on the release signal. The isolated spring track’s fraction above 1.5 kHz fell from 72.3% to 19.3%. The attack still reads as metal and the low recoil is clearer. The remaining pitch and the desirability of a more distant microphone are artistic questions. This concludes sound tuning. No fourth pass.

## Release audition

Heard all 24 release Studio masters, including both spaces for the pendulum. The long room was heard in sections. Also switched between loudness-matched sources on selected excerpts including Midnight, the glass run and the water system. The first two finished mixes use the same masters as the gallery. Use the lossless files for full-band playback.

- **Machine scale and motion.** Tiny wheel joints and the release near the end of Midnight are easier to follow than in the workshop replay. The landing pads have distinct attacks and differing lengths of vibration. The rolling grain changes with speed and the orbit in the funnel is audible. Glass versus steel is harder to distinguish on a long incline than on a landing. There is still a low-mid pulse on fast runs.
- **Mechanical and musical.** The pendulum's attacks overlap a changing pitched tail. The larger room is more evident after short impacts than while the bell is ringing. The four-row cascade can collapse into a general rattle. The exposed bar, buzzer and whistle remain comparatively pure. Listen for a manufactured regularity on repeated gears and train motion.
- **Fluids.** Flow follows the recorded system, with separate surges and impacts. Bubbles are more legible than in the workshop hiss, sometimes conspicuously so in The Curtain Call. Turbulence, spray and the relationship between air pressure and a whistle would benefit from real, close-recorded comparisons.
- **Perspective.** No obvious cut clicks in the extracts. A downmix cannot establish the quality of left-to-right movement. Audition the original stereo across the cut in Midnight at 2.6 s, then compare the quiet return of the bell in the two spaces. Check the smaller sounds on ordinary speakers as well as headphones.

There are three completed refinement passes. Subsequent changes were for timing, cache and export correctness, integration and performance. A near-zero filter-state optimization was checked against every release master. All 24 remained byte-identical.

## Wooden ramp follow-up after RG Render 1.2.0

A listener described the sustained roll as wind hitting a microphone. For `studio-1.0.1`, compare Glass on maple and Steel on walnut at matched loudness. Listen to the slow start, then the short, increasingly frequent contacts before the stop at 4.3375 s. The revised roll has less low rumble and a more pronounced grain. Judge the fast end in stereo for excessive roughness.

| Share of power below 450 Hz during the roll | 1.2.0 Studio | Revised Studio |
| --- | ---: | ---: |
| Glass on maple | 27.2% | 2.8% |
| Steel on walnut | 31.7% | 3.7% |

Measured from 0.85 to 4.26 s on the 48 kHz mono average of each stereo master. The interval excludes the landing and stop. Divide the sum of Welch power density below 450 Hz by the sum over all bins, using 4096 samples per segment and 3072 samples of overlap.

Ten of 24 Studio mixes changed. The other 14 matched the release WAVs byte for byte. To check the stop, render a second copy with only that impact's impulse zeroed and ambience off in both copies. Match gain on the preceding 20 ms. The stop first differed from the control within one sample of its scheduled position for both marbles at all six playback speeds.
