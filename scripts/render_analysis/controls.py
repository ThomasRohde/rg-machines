"""Link independent optical controls to their measured files for the offline viewer."""
from .jobs import read, require
from .media import Image, data_uri, checksum


def plate(name, title, caption, image, measurements):
    with Image.open(image) as preview:
        w, h = preview.size
        preview.verify()
    return dict(name=name, title=title, caption=caption, image=data_uri(image),
                sha256=checksum(image), width=w, height=h, measurements=measurements)


def collect(root, sources, *, geometry="exact", gpu=True, transport=None):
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
