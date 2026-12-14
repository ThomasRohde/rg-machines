"""One-to-one film strips and luma changes on independent motion correspondences."""
from argparse import ArgumentParser
from pathlib import Path
from .coverage import groups, mask
from .jobs import Job, cv, np, read, require, write
from .media import Image, ImageDraw, checksum, font, srgb8
from .metrics import y709
from .motion_edges import Guides, verify
from .rigid import remap


def plot(root, group, frame, window, indices, names, output):
    spec = group["motionErrors"]
    guides = Guides(root/spec["guides"])
    folder = root/spec["masks"]
    data = read(root/spec["path"])
    ref = Job(root/group["reference"])
    jobs = [Job(root/p["job"]) for p in group["points"]]
    verify(data, ref, jobs, folder, guides, sorted(jobs[0].indices))
    require(frame in data["transitions"], "Select a pair inside one shot")
    x, y, w, h = window
    require(0 <= x <= ref.shape[1]-w and 0 <= y <= ref.shape[0]-h and w >= 280 and h >= 110,
            "Outside the sensor or too small for the labels")
    require(len(indices) == len(set(indices)) == len(names) and all(0 <= i < len(jobs) for i in indices),
            "Wrong comparison columns")
    crop = np.s_[y:y+h, x:x+w]
    xy, _, valid, distance = guides.mapping(frame, frame-1)
    valid &= distance < .35
    stamp = data["masks"][data["frames"].index(frame)]
    labels = groups(mask(folder, frame, stamp, ref.shape))
    width = max(1130, 40+(len(names)+1)*(w+8))
    page = Image.new("RGB", (width, 3*h+209), "#10282b")
    draw = ImageDraw.Draw(page)

    def label(px, py, value, size=17, bold=False, colour="#f4f3e8"):
        draw.text((px, py), value, font=font(size, bold), fill=colour)

    label(22, 14, f"Two exposures    /    F{frame-1:03} to F{frame:03}    ·    {ref.shape[1]} × {ref.shape[0]}", 24, True)
    label(22, 51, "Native pixels. Below, the left map shows the Cycles change. The other maps show the error in that change.", 16, False, "#afd5cc")
    columns = []
    for j, (name, job) in enumerate(zip(["Cycles", *names], [ref, *(jobs[k] for k in indices)], strict=True)):
        start = 22+(w+8)*j
        label(start, 86, name, 18, True)
        values = []
        for k, i in enumerate([frame-1, frame]):
            rgb = job.pixels(job.receipt(i))
            values.append(y709(rgb)*255)
            page.paste(Image.fromarray(srgb8(rgb[crop])), (start, 119+k*(h+6)))
            del rgb
        change = values[1] - remap(values[0], xy)
        if j == 0:
            baseline = change
        else:
            change -= baseline
        delta = np.abs(change[crop])
        matched = valid[crop]
        # Single linear scale for each column. Reserve blue for invalid pairs.
        level = np.rint(np.minimum(delta*255/12, 255)).astype(np.uint8)
        chart = np.repeat(level[..., None], 3, 2)
        chart[~matched] = (23, 66, 94)
        page.paste(Image.fromarray(chart), (start, 131+2*h))
        value = float(delta[matched].mean()) if matched.any() else None
        region = matched & (labels[crop] == 3)
        metal = float(delta[region].mean()) if region.any() else None
        columns.append(dict(name=name, id=job.id, mean=value, mixedMetal=metal))
        if value is not None:
            label(start, 137+3*h, ("Change" if not j else "Change error")+f"   {value:.2f}", 16)
    label(22, 171+3*h, "Mean absolute change in matched luma, 0–255. White = 12 or more. Blue = no reliable match.", 16, False, "#afd5cc")
    page.save(output)
    result = dict(schema="rg-motion-strip/1", source=data["source"], reference=ref.id, columns=columns,
                  matched=int(valid[crop].sum()), box=window, pair=[frame-1,frame], file=checksum(output),
                  input=checksum(root/spec["path"]))
    write(output.with_suffix(".json"), result)
    return result


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("group")
    parser.add_argument("output", type=Path)
    parser.add_argument("--root", type=Path, default=Path("output/benchmark"))
    parser.add_argument("--plan", type=Path, default=Path(__file__).with_name("study.json"))
    parser.add_argument("--box", type=int, nargs=4, required=True)
    parser.add_argument("--frame", type=int, required=True)
    parser.add_argument("--columns", type=int, nargs="+", required=True)
    parser.add_argument("--names", nargs="+", required=True)
    args = parser.parse_args()
    cv.setNumThreads(1)
    group, = (g for g in read(args.plan)["ablations"] if g["name"] == args.group)
    data = plot(args.root, group, args.frame, args.box, args.columns, args.names, args.output)
    for row in data["columns"]:
        print(row["name"], row["mean"], row["mixedMetal"])


if __name__ == "__main__":
    main()
