"""Link independent optical controls to their measured files for the offline viewer."""
from .jobs import read, require
from .media import Image, data_uri, checksum


def plate(name, title, caption, image, measurements):
    with Image.open(image) as preview:
        w, h = preview.size
        preview.verify()
    return dict(name=name, title=title, caption=caption, image=data_uri(image),
                sha256=checksum(image), width=w, height=h, measurements=measurements)


def glass_study(checks, source, spec):
    """Match the raw f32 and EXR images in each intervention to its metrics."""
    def verify(path, reference, name):
        row = read(checks / path / name)
        require(row["frame"] == 14 and row["source"] == source and row["shutter"] == 90
                and row["crop"] == [840, 252, 200, 200], "Glass control changed")
        for file, digest in row["sha256"].items():
            folder = reference if file.endswith(".exr") else path
            require(checksum(checks / folder / file) == digest, "Glass sample changed")
        return row

    rows = {name: verify(path, spec["reference"], "comparison.json")
            for name, path in spec["studies"].items()}
    reference = rows["original"]
    require(all(row["schema"] == "rg-marble-comparison/1" and row["samples"] == 512
                and row["cycles"] == reference["cycles"] and row["poses"] == reference["poses"]
                and {k: v for k, v in row["sha256"].items() if k.endswith(".exr")} ==
                    {k: v for k, v in reference["sha256"].items() if k.endswith(".exr")}
                for row in rows.values()), "Different marble reference")
    def blue(study, key):
        return rows[study]["comparisons"][key]["ratioSmooth"][2]

    light = plate("Background", "What light is reaching the marble?",
        "Using the visible world colour property instead of the connected shader led to "
        f"{blue('original', 'bare'):.3f} times the reference blue in the bare ball. Matching the "
        f"actual neutral light brought this to {blue('neutral', 'bare'):.3f}. In the complete "
        f"workshop the ratio went from {blue('original', 'full'):.3f} to {blue('neutral', 'full'):.3f}. "
        "These are median pixel ratios inside a 55 px disk after a Gaussian blur of σ = 2 px. "
        "The corrected test appears here, with Cycles on top.",
        checks / spec["studies"]["neutral"] / "glass-workshop.png", rows)
    yield light
    if "candidate" in rows:
        candidate = rows["candidate"]
        yield plate("Roughness", "Rough interfaces after a bounce",
            f"The wide filter reduced the blue ratio in the complete scene to {blue('wide', 'full'):.3f}. "
            f"The {candidate['kernel']} experiment shown here gives {blue('candidate', 'full'):.3f}. "
            "These raw 512-sample frames isolate the effect of an interface, an inlay and their surroundings. "
            f"Compared with Cycles with its glossy filter disabled, the blue ratio in the "
            f"complete scene was {candidate['alternatives']['unblurred']['ratioSmooth'][2]:.3f}. "
            "The third row shows smoothed signed error, magnified four times about grey. "
            "A ratio near one can still hide a difference in reflection shape or noise.",
            checks / spec["studies"]["candidate"] / "glass-workshop.png",
            dict(test=candidate["kernel"], ratio=blue("candidate", "full")))

    if "lights" in spec:
        from .light_paths import verify as lamp_control
        paths = checks / spec["lights"]
        data = lamp_control(checks / spec["reference"], paths)
        require(data["source"] == source, "Mismatched lighting control")
        def ratio(key):
            return data["comparisons"][key]["ratioSmooth"][2]
        yield plate("Caustics", "Which lighting decisions affect the moving glass?",
            f"With the same lights, disabling the Cycles caustic caster changed the median "
            f"blue ratio from 1.000 to {ratio('caster-off'):.3f}. With the glossy filter off, "
            f"the two values were {ratio('no-blur'):.3f} and {ratio('no-blur-caster-off'):.3f}. "
            "These exposures isolate the interaction of those settings. Every timing and main-film "
            "quality comparison keeps both options at the original Cycles settings.",
            paths / "exposures.png", data)
    if spec.get("paths"):
        from .interface import measure as glass_paths
        data, _ = glass_paths(checks, source)
        require(data == read(checks / "glass-paths.json"), "Stale glass lighting comparison")
        paths = {r["name"]: r for r in data["rows"]}
        control = paths["closed-queue"]
        panel = paths["panel-soft-queue"]
        ratios = panel["comparison"]["ratioSmooth"]
        yield plate("Paths", "Which rays should light the curved glass?",
            "Each trial uses the same moving marble. The first native column retains the physical "
            "microscopic roughness through the entire path. Later columns broaden indirect scattering. "
            "Panel variants also connect the glass to the three finite lights and leave the sun "
            "to the continuation ray on exit from the glass. With the 0.25 filter and panels the "
            f"median channel ratios were {ratios[0]:.3f}, {ratios[1]:.3f} and {ratios[2]:.3f}. "
            f"The smoothed linear error went from {control['mae']:.5f} to {panel['mae']:.5f}. "
            "The white spots in the residual also show why the median alone is insufficient.",
            checks / "glass-paths.png", data)
    if "seeds" in spec:
        by_name = {k: verify(d, spec["seeds"]["split"], "variance.json")
                   for k, d in spec["seeds"].items()}
        split = by_name["split"]
        require(all(r["schema"] == "rg-glint/1" and r["poses"] == reference["poses"]
                    and r["targetSamples"] == 4096 and r["materialSeed"] == split["materialSeed"]
                    and r["seeds"] == split["seeds"] and r["samples"] == split["samples"]
                    and r["sha256"]["target.exr"] == split["sha256"]["target.exr"]
                    and r["blender"] == split["blender"] and r["shaders"] == split["shaders"]
                    for r in by_name.values()), "Different highlight trials")
        require(split["kernel"] == "microglass" and by_name["unsplit"]["kernel"] == "unsplit",
                "Use the paired split-emitter controls")
        c = split["blender"]["glints"]
        a, b = [by_name[k]["native"]["glints"] for k in ("unsplit", "split")]
        yield plate("Highlights", "How stable is a reflection from one draw to the next?",
            f"{split['seeds']} independent ray sequences at {split['samples']} paths per pixel, with "
            "materials and motion frozen. No denoising. In the bright regions the RMS variation in linear "
            f"luminance was {c['rmsNoise']:.3f} for Cycles and {a['rmsNoise']:.3f} for stochastic native "
            f"reflection. Sampling reflected lights on every primary glass hit gave {b['rmsNoise']:.3f}. "
            "The mask uses luminance above 1 after smoothing a separate 4,096-sample Cycles image. "
            "This measures sampling variance at one exposure, a different effect from flicker during motion.",
            checks / spec["seeds"]["split"] / "variance.png", by_name)
    if spec.get("reflection"):
        from .highlights import measure
        data, _ = measure(checks, source)
        require(data == read(checks/"glass-light.json"), "Reflection measurement changed")
        inner = [c["luminance"]["core"] for c in data["cases"]]
        yield plate("Sun glint", "Why a single high-sample frame can mislead",
            f"At frame 14, the inner reflection looks brighter in Rust than in the "
            f"512-path Cycles crop. Inside a 16-pixel radius, that crop averaged "
            f"{inner[0]['mean']:.3f} in linear luminance. Across 24 independent 96-path "
            f"Cycles exposures the mean was {inner[1]['mean']:.3f}, ranging from "
            f"{inner[1]['minimum']:.3f} to {inner[1]['maximum']:.3f}. The 4,096-path "
            f"reference gave {inner[2]['mean']:.3f}. The right columns are three "
            "native experiments with different limits on the broadening of indirect "
            "glass reflections. The two circles were chosen by inspection. These local "
            "averages do not measure shape or establish a winner across the film.",
            checks/"glass-light.png", data)


def collect(root, sources, *, geometry="exact", gpu=True, transport=None, marble=None, side=None,
            lamps=None, receiver=None, workshop=None, finish=None, turning=False, routing=None, depth=False, solar=False,
            solar_track=(), windows=False, impact=False, events=False, paths=False, scatter=False, flight=False, focus=False, lens=False, extended=False, singles=False, disc=False, ablations=()):
    """Only embed images whose accompanying source IDs and test structure agree."""
    checks = root / "checks"
    films = {"bell": "Breakfast Bell", "room": "Across the Room"}
    camera = {p.stem[:-4]: read(p) for p in sorted(checks.glob("*-cpu.json"))}
    require(len(camera) == 8 and all(v["frames"] and v["poses"] and v["visible"]
                                     for v in camera.values()), "Missing browser projection check")
    count = sum(x["frames"] for x in camera.values())
    poses = sum(x["poses"] for x in camera.values())
    worst = max(x["worstPixels"] for x in camera.values())
    plates = []
    folder = checks / "photometry"
    photometry = read(folder / "reflection.json")
    maple = photometry["sun"]["Maple"]
    require(maple["patches"] > 0 and photometry["world"], "Surface controls missing")
    plates.append(plate("Light", "How the finish reflects light",
        f"At {maple['patches']} combinations of light and viewing angle the mean absolute "
        f"maple error went from {maple['before']:.3f} to {maple['after']:.3f} stops. "
        "These tests isolate the response of the surface. The chart uses measured Cycles "
        "patches and a CPU evaluation of the same shader functions used on the GPU.",
        folder / "reflection.png", photometry))

    layers = read(folder / "layers-complete.json")
    require(layers["schema"] == "rg-layers/1" and len(layers["sha256"]) == 6 and
            all(checksum(folder / k) == v for k, v in layers["sha256"].items()),
            "Unexpected angular response records")
    from .plot_layers import MODELS, match
    records = {k: read(folder / f"response-{k}.json") for k in MODELS}
    require(layers["scores"] == match(records), "Changed angular response")
    sun = layers["scores"]["sun"]["Mean"]
    plates.append(plate("Layers", "Which surface treatment matches the measured light?",
        f"The mean directional error over seven finishes was {sun['layered']:.5f} stops with "
        f"reciprocal coupling and {sun['view']:.5f} with a view-weighted base. Adding approximate "
        f"multiple scattering gave {sun['balanced']:.5f}. Accounting for that reflected light "
        f"when computing the remaining pigment response gave {sun['closed']:.5f}. The chart "
        "excludes movie lighting, motion, textures and denoising.",
        folder / "layers-complete.png", layers))

    folder = checks / "exposure"
    settings = [read(folder / f"{stem}.json") for stem in ("sensor", "matched")]
    require([len(a["trials"]) for a in settings] == [24, 24] and
            [r["name"] for r in settings[0]["trials"]] == [r["name"] for r in settings[1]["trials"]],
            "Exposure set mismatch")
    old, new = (v["worst"] for v in settings)
    plates.append(plate("Shutter", "Blur, focus and shot boundaries",
        f"Across 24 white targets, matching the Cycles shutter lookup reduced the largest shift "
        f"of the light centre from {old[2]:.3f} to {new[2]:.3f} pixels. The largest RMS width "
        f"difference fell from {old[3]:.3f} to {new[3]:.3f} pixels. Clamping camera motion at "
        "a cut keeps the previous shot out of the picture.",
        folder / "matched.png", dict(before=old, after=new, trials=len(settings[1]["trials"]))))

    folder = checks / "flow-exact"
    flow = read(folder / "audit-camera.json")
    require(flow["source"] == sources[films["bell"]] and flow["camera"] and flow["pairs"],
            "Unexpected motion guide selection")
    means = flow["mean"]
    plates.append(plate("Motion", "Which pixels can move between frames?",
        f"For {len(flow['pairs'])} directed frame pairs, {means['eligible']:.1%} of pixels "
        "passed the geometry checks before testing colour. The mean of the per-pair 99th "
        f"percentiles for round-trip error was {means['roundtripP99']:.4f} pixels. These "
        "are pinhole surface tracks. They cannot follow a reflection through the moving glass.",
        folder / "reprojection-camera.png", flow))

    folder = checks / "stock-v2" / "verified"
    stocks = read(folder / "quality.json")
    require(len(stocks) == 12, "Incomplete material control")
    end = stocks["end"]
    plates.append(plate("Texture", "Grain and surface roughness",
        "Three scales per finish isolate the wood, brass and paint from lighting. "
        f"Mean linear end-grain colour error changed from {end['basic']['linearMAE']:.5f} "
        f"to {end['detail']['linearMAE']:.5f}. Roughness is amplified for viewing. The "
        "detailed shader approximates the filter footprint on curved surfaces and secondary rays.",
        folder / "stocks.png", stocks))

    folder = checks / "exposure"
    spatial = read(folder / "noise.json")
    require(spatial["schema"] == "rg-spatial/1" and len(spatial["targets"]) == 24,
            "Incomplete sample comparison")
    pick = spatial["rows"][spatial["illustrated"]]
    require(pick["side"] == 8 and pick["joint"], "Show the joint 8 by 8 sampling control")
    samples = {s["samples"]: s for s in pick["statistics"]}
    plates.append(plate("Sampling", "Motion and aperture sampling",
        "This test distributes samples over shutter time and the nine-blade aperture together. "
        "Each pixel in an 8 × 8 region uses its own set of rays. At 48 samples, the RMS noise "
        f"ratio was {samples[48]['ratio1']:.3f} for a pixel and {samples[48]['ratio4']:.3f} for a "
        f"four-pixel-square mean. At eight samples those ratios were {samples[8]['ratio1']:.3f} "
        f"and {samples[8]['ratio4']:.3f}. Values under one favour the joint method. This isolates "
        "camera sampling before illumination and denoising.", folder / "noise.png", spatial))

    folder = checks / "glass"
    from .plot_glass import verify as verified_panes
    panes = verified_panes(folder)
    plates.append(plate("Glass", "Transmission through two glass surfaces",
        "In the first shader every surface applied the entire tint of the solid. Splitting it "
        "between entry and exit reduced mean scene-linear RGB error from "
        f"{panes['before']:.5f} to {panes['after']:.5f} against the workshop material at six "
        f"angles. The largest channel error was {panes['peak']:.5f}. The native test evaluates "
        "the shader’s smooth dielectric on the CPU. The rolling ball adds curved refraction, "
        "reflections and a twisted insert.", folder / "glass.png", panes))

    from .plot_panels import measure as emitter_test
    panels = emitter_test(checks / "panels.json")
    require(panels == read(checks / "panels.summary.json"), "Stale panel test")
    base, packed, _, joint = panels["trials"][:4]
    shade, combined = panels["trials"][4], panels["trials"][-1]
    plates.append(plate("Window", "Sampling the workshop lights",
        f"At 48 samples, combining the choice of lamp and the sample position lowered the "
        f"error on an open surface from {base['rms'][6]:.2%} to {packed['rms'][6]:.2%}. "
        f"Favouring the nearer parts of each lamp reduced it further to {joint['rms'][6]:.2%}. "
        f"With part of the light blocked, the original and combined results were "
        f"{shade['rms'][6]:.2%} and {combined['rms'][6]:.2%}. This test excludes the sun "
        "and indirect light. It uses one sample per estimate step in every variant.",
        checks / "panels.png", panels))

    if lamps:
        from .plot_panels import verify_extended
        choices = verify_extended(checks / lamps, panels)
        solid, local, combined = [choices["trials"][k] for k in (4, 5, 7)]
        blocked = choices["trials"][-1]
        plates.append(plate("Selection", "Choosing a light from the surface",
            "Local selection estimates each panel's contribution using its size, output, facing "
            "and distance to the surface. Solid-angle sampling changes where the ray lands. "
            f"At 12 samples on the open test, the relative RMS error was {base['rms'][2]:.2%} "
            f"with uniform area sampling, {solid['rms'][2]:.2%} with solid angles, "
            f"{local['rms'][2]:.2%} with local choice and {combined['rms'][2]:.2%} with both. "
            f"In partial shadow it was {shade['rms'][2]:.2%} and {blocked['rms'][2]:.2%} "
            "for the first and last methods. The film tests also measure shading cost.",
            (checks / lamps).with_suffix(".png"), choices))

    if receiver:
        from .plot_panels import verify_receiver
        require(lamps, "Receiver trial requires the earlier lighting control")
        study = verify_receiver(checks / receiver, choices)
        responses = {(v["method"], v["blocked"]): v["rms"][2] for v in study["trials"]}
        def pair(mode):
            return " / ".join(f"{responses[mode,b]:.2%}" for b in (False, True))
        plates.append(plate("Orientation", "Which windows face the surface?",
            "The local method weights the lamp by its projected area and distance. Facing also "
            "integrates the positive projection on the receiving surface. Even a panel whose "
            "centre is below the horizon can light the surface along its top edge. A small "
            "minimum chance keeps all three lights in play. The final ray uses the true geometry. "
            f"At 12 samples, open / partly shadowed RMS error was {pair('local-warp')} with local "
            f"selection, {pair('facing-warp')} with facing and {pair('blend-warp')} with a half "
            "blend. The chart compares uniform sampling with facing in the two rows below each curve.",
            (checks / receiver).with_suffix(".png"), study))

    if finish:
        from .finish_proof import studies as finishes
        for fields in finishes(root, sources[films["bell"]], finish):
            plates.append(plate(*fields))
    if turning:
        from .turning_proof import verified as turning_match
        plates.append(plate(*turning_match(root, sources[films["bell"]])))
    if workshop:
        from .room_light import capture
        group, = (g for g in ablations if g["name"] == workshop)
        measured, _ = capture(root, group)
        study = read(checks/"workshop-light.json")
        image = checks/"workshop-light.png"
        require(study == {**measured, "image": checksum(image)}
                and study["source"] == sources[films["room"]], "Mismatched Room lamps")
        base, local, glossy, together = study["summary"]
        plates.append(plate("Room light", "The floor, the rail and a glass marble",
            "On eleven views at 960 × 540 the starting Rust model differed from the 96-cap Cycles render by "
            f"{base['mae']:.2f} brightness levels. Changing the panel draw and light weights gave "
            f"{local['mae']:.2f}. Changing the glossy filter and connections through glass alone gave "
            f"{glossy['mae']:.2f}. Both together gave {together['mae']:.2f}. These are mean absolute errors "
            "on a 0 to 255 display scale. The crops show where the estimates changed. The new lighting "
            "reduces the bright cast on the rail but some of the glass is now darker than Cycles.",
            image, study))

    if side:
        from .plot_side_light import verify as wall_evidence
        result = wall_evidence(checks, side)
        patch = next(row for row in result["sets"]["room"]["control"]["positions"]
                     if row["frame"] == 380)
        plates.append(plate("Side light", "Why does the parquet change across the room?",
            "The left wall passes shadow rays and blocks reflected rays. That makes the balance "
            "between light sampling and surface sampling visible. The test changes the lamp's "
            "multiple importance sampling (MIS) setting while leaving the wall and all four lights in place. "
            f"On a white patch near the floor seen in frame 380, Cycles retained an estimated "
            f"{patch['cyclesAll']:.1%} of the side light. Uniform native sampling predicts "
            f"{patch['nativeUniform']:.1%}. The curves test other weight choices on the same "
            "direct illumination. They omit the floor finish and the rest of the scenery.",
            (checks / side).with_suffix(".png"), result))

    for movie, name in films.items():
        control = checks / f"ids-{movie}-{geometry}"
        folder = control / "blender-geometry"
        results = read(folder / "silhouettes.json")
        frames = results["info"]["frames"]
        require(results["source"] == sources[name] and
                results["pixels"] == 320 * 180 * len(frames) and
                [r["index"] for r in results["rows"]] == frames,
                f"Wrong Blender geometry control for {name}")
        uv = list(results["attributes"]["uvTexels"].values())
        different, total = [sum(v[key] for v in uv) for key in ("above", "samples")]
        plates.append(plate("Bell mesh" if movie == "bell" else "Room mesh",
            f"{name} · independent meshes",
            f"The closest material disagrees at {results['mismatches']:,} of {results['pixels']:,} "
            f"pinhole samples. The count away from boundaries is {results['interiorDisagreements']:,}. "
            f"Among {total:,} samples on matching textured surfaces within 0.05 mm of the same depth, "
            f"{different:,} differ by more than one texel on a 4,096-pixel tile. The red overlay shows "
            "material disagreements. Sparse centre rays can miss fine edges.",
            folder / "agreement.png", results))
        if gpu:
            vis = read(control / "agreement.json")
            require(vis["source"] == sources[name] and vis["frames"] == frames and
                    len(vis["rows"]) == len(frames) * 3 and
                    vis["pixels"] == len(frames) * 3 * 960 * 540, "Bad GPU shutter control")
            plates.append(plate("Bell motion" if movie == "bell" else "Room motion",
                f"{name} · ray visibility during exposure",
                "The independent CPU rasterizer and OptiX traced the same rays at one eighth, half "
                f"and seven eighths of the shutter. {vis['errors']:,} of {vis['pixels']:,} rays "
                f"disagreed on instance or material. {vis['awayFromEdge']:,} were away from edges. "
                "Crosses mark projected roots. Yellow marks pixels where both methods see motion.",
                control / "motion.png", vis))
    if marble:
        plates.extend(glass_study(checks, sources[films["bell"]], marble))
    if solar:
        from .solar_closure import verify as reflected
        plates.append(plate(*reflected(root, sources["Breakfast Bell"])))
    if disc:
        from .disc_study import verify as distribution
        plates.append(plate(*distribution(root, sources["Breakfast Bell"])))
    if windows:
        from .moving_windows import verify as regions
        from .glint_profile import verify as glint
        plates.extend(plate(*v) for v in regions(root, sources["Breakfast Bell"]))
        plates.append(plate(*glint(root, sources["Breakfast Bell"])))
    if events:
        from .events import evidence as exact_instants
        plates.append(plate(*exact_instants(root, sources)))
    if singles:
        from .single_frame import evidence as singles_plate
        plates.append(plate(*singles_plate(root, sources)))
    if extended:
        from .extended import evidence as extended_plate
        plates.append(plate(*extended_plate(root, sources)))
    if lens:
        from .lens import evidence as lens_plate
        plates.append(plate(*lens_plate(root, sources)))
    if focus:
        from .focus import evidence as focus_plate
        plates.append(plate(*focus_plate(root, sources["Across the Room"])))
    if flight:
        from .flight import evidence as flight_plate
        plates.append(plate(*flight_plate(root, sources["Across the Room"])))
    if scatter:
        from .scatter import evidence as bounce_plate
        plates.append(plate(*bounce_plate(root, sources["Breakfast Bell"])))
    if paths:
        from .native_windows import evidence as paths_plate
        plates.append(plate(*paths_plate(root, sources["Breakfast Bell"])))
    if impact:
        from .impact import verify as impact_plate
        plates.extend(plate(*v) for v in impact_plate(root, sources["Breakfast Bell"]))
    if solar_track:
        from .solar_track import verify as track
        for scope in solar_track:
            plates.append(plate(*track(root, sources["Breakfast Bell"], scope)))
    if depth:
        from .depth_proof import verify as depths
        plates.append(plate(*depths(root, (sources["Breakfast Bell"], sources["Across the Room"]))))
    if routing:
        from .reordering import verify as schedules
        plates.append(plate(*schedules(root, sources[films["bell"]], routing)))
    if transport:
        # Keep the older controls tied to the actual compiled shader digest.
        # The new worker's regression check is independent of these results.
        record = read(root / "trial-default-32" / "rust-01" / "job.json")["spec"]
        simple = read(checks / "exposure" / "gpu-1.json")
        motion = read(checks / "motion-1" / "motion.json")
        earlier = read(checks / "inputs-2" / "agreement.json")
        require(record["input"] == sources[films["bell"]] and simple["build"] == motion["build"] ==
                earlier["shaders"] == record["native"]["shader"], "Early motion control shader mismatch")
        require(simple["passed"] and len(simple["results"]) == 17 and
                all(x["mismatch"] == 0 for x in simple["results"]), "Moving plane control failed")
        require(len(motion["measurements"]) == 36 and all(
            x["delta"]["changed"] == 0 for x in motion["measurements"]), "Inconsistent coverage")
        plates.append(plate("Shutter rays", "What motion should the lens see?",
            f"All 17 early shaders agreed with the analytical moving target on {simple['raysPerVariant']:,} "
            "rays each. In the film we switched glass and pips to white emitters. Moving the camera and "
            "the object together partly cancels their apparent motion. The nine-pose average is an "
            "independent estimate using frozen geometry. The last column reverses the object trajectory.",
            checks / "motion-1" / "isolate.png", dict(plane=simple, film=motion)))
        amount = lambda m: sum(row[k]["count"] for row in m["rows"] for k in ("albedo", "normal"))
        example = next(b for b in earlier["rows"] if b["frame"] == 50 and
                       b["kernel"] == "default" and b["samples"] == 16)
        require(example["albedo"]["count"] > 0, "Expected early motion regression not found")
        tested = read(checks / transport / "control.json")
        require(tested["source"] == record["input"] and set(tested["qualities"]) ==
                {"cinematic", "production"} and "default" in tested["kernels"], "Missing preset")
        verified = read(checks / transport / "agreement.json")
        require(verified["schema"] == earlier["schema"] == "rg-primary-guide-control/1" and
                amount(verified) == 0 and {x["frame"] for x in verified["rows"]} == {14, 50},
                "The delivery shader changed the primary guides")
        builds = [read(root / "native-4k" / name / "job.json")["spec"]["native"]["shader"]
                  for name in ("rust-01", "rust-production-01")]
        require(builds == 2 * [verified["shaders"]], "Different delivery shaders")
        plates.append(plate("Path check", "Can a bounce change which surface the camera sees?",
            "Each row compares a first-hit pass with the albedo of the same rays during full transport. "
            f"The original control changed {example['albedo']['count']:,} pixels across the tested 96 rows "
            "of frame 50. The following three early candidates avoided that blur. After separating camera "
            f"and bounce traversal we checked {verified['pixelPairs']:,} pixel pairs on the delivery build. "
            "No channel of the albedo or normal guides changed by more than 0.00001.",
            checks / "inputs-2" / "guide-comparison.png", dict(original=earlier, delivery=verified)))
    maximum = f"{worst:.3g}" if worst >= 1e-6 else "less than 0.000001"
    return dict(intro=f"Across {len(camera)} exports the browser and Rust evaluated "
                f"{poses:,} object poses at {count:,} frame times. Their largest projected position "
                f"difference was {maximum} pixels at 1080p. The tests below check lighting, surface "
                "detail, depth of field, shutter timing and visibility.", worstPixels=worst,
                cameras=camera, plates=plates)
