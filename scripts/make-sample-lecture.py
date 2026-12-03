"""Builds the bundled sample lecture (src/lib/samples/sample-lecture.ts).

Run: python3 scripts/make-sample-lecture.py   (needs: pip install python-pptx)
The slides are original teaching text written for LectureLab's quick start.
"""
import base64, io
from pptx import Presentation
from pptx.util import Inches

SLIDES = [
    ("Photosynthesis", "Sample lecture for LectureLab's quick start\nHow plants turn light into food"),
    ("What photosynthesis does", "Plants, algae and some bacteria turn light energy, water and carbon dioxide into glucose and oxygen.\nOverall equation: 6CO2 + 6H2O + light energy -> C6H12O6 + 6O2"),
    ("Where it happens: the chloroplast", "Chloroplasts are the organelles where photosynthesis takes place.\nThylakoid membranes hold chlorophyll and run the light-dependent reactions.\nThe stroma is the fluid around the thylakoids, where the Calvin cycle runs."),
    ("Chlorophyll", "Chlorophyll is the green pigment that absorbs light.\nIt absorbs mostly red and blue light and reflects green, which is why leaves look green."),
    ("Stage 1: the light-dependent reactions", "Light energy is captured by chlorophyll in the thylakoid membranes.\nWater molecules are split, which releases oxygen as a by-product.\nThe captured energy is stored in two carrier molecules: ATP and NADPH."),
    ("Stage 2: the Calvin cycle", "The Calvin cycle runs in the stroma and does not need light directly.\nIt uses ATP and NADPH from stage 1 to fix carbon dioxide into a sugar called G3P.\nG3P is used to build glucose."),
    ("RuBisCO", "RuBisCO is the enzyme that captures carbon dioxide at the start of the Calvin cycle.\nIt is thought to be the most abundant protein on Earth."),
    ("Limiting factors", "Three factors limit the rate of photosynthesis: light intensity, carbon dioxide concentration and temperature.\nThe factor in shortest supply sets the overall rate."),
    ("Photosynthesis and respiration", "Photosynthesis stores energy in glucose; cellular respiration releases it.\nThe outputs of one are the inputs of the other: glucose and oxygen feed respiration, and carbon dioxide and water feed photosynthesis."),
    ("Exam tips", "The oxygen released comes from water, not from carbon dioxide.\nKnow where each stage happens: light-dependent reactions in the thylakoids, the Calvin cycle in the stroma."),
]

p = Presentation()
p.slide_width, p.slide_height = Inches(13.33), Inches(7.5)
for title, body in SLIDES:
    s = p.slides.add_slide(p.slide_layouts[1])
    s.shapes.title.text = title
    s.placeholders[1].text = body
buf = io.BytesIO()
p.save(buf)
b64 = base64.b64encode(buf.getvalue()).decode()
lines = [b64[i : i + 120] for i in range(0, len(b64), 120)]
with open("src/lib/samples/sample-lecture.ts", "w") as f:
    f.write("/**\n * The quick-start sample lecture: 10 original slides on photosynthesis,\n * bundled so the first quiz works with no download and no internet.\n * Regenerate with scripts/make-sample-lecture.py.\n */\n")
    f.write('export const SAMPLE_LECTURE = {\n  course: { title: "Sample: Biology 101", code: "SAMPLE" },\n  filename: "Sample lecture - Photosynthesis.pptx",\n  base64:\n')
    f.write("    " + " +\n    ".join(f'"{l}"' for l in lines) + ",\n} as const;\n")
print(len(buf.getvalue()), "bytes")
