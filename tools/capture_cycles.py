"""Robust 30 Hz stroke cycles from cached PoseLandmarker rows (tools/train_poses.py).
Only derived motion data is exported. Run from the project root.
"""
import json
from pathlib import Path

import numpy as np

# Aligned at the estimated ball contact, not at the most extended wrist.
TAKES = {
    'blueFore': ('blueFH', (.46, -.89), [7357, 7381, 7405, 7430, 7454, 7477]),
    'blueBack': ('blue', (.46, -.89), [61, 82, 101, 120, 140, 160]),
    'blackFore': ('blackDrill', (.63, -.78), [17100, 17138, 17176, 17215]),
    'blackBack': ('black', (-.85, .53), [51, 71, 91, 111, 130, 150]),
}
KEY = 9

def capture(name, axes, contacts):
    rows = json.loads(Path('.pose-deps', name + '.json').read_text())
    x, z = np.asarray(axes) / np.linalg.norm(axes)
    basis = np.array([[x, 0, z], [0, -1, 0], [z, 0, -x]])
    takes = []
    for contact in contacts:
        curve = []
        for k in range(contact-KEY, contact+13):
            f = np.array(rows[str(k)])
            p = f[:, 3:6] @ basis
            hip = p[[23,24]].mean(0)
            shoulders = p[[11,12]].mean(0)
            def yaw(a):
                return np.arctan2(-a[2], a[0])
            def unit(a):
                return a / max(1, np.linalg.norm(a))
            def pole(a,b,c):
                line = unit(c-a)
                return unit(b-a-line*np.dot(b-a,line))
            # Use the heel-to-toe line and stance midpoint to measure
            # loading. Hip-centred estimates alone have no translation.
            feet = p[[27,28]]
            spread = feet[1]-feet[0]
            shift = np.dot(hip-feet.mean(0),unit(spread))
            height = (f[[27,28],1].mean()-f[[23,24],1].mean())
            torso = shoulders-hip
            curve.append([
                1000*yaw(p[12]-p[11]),1000*yaw(p[24]-p[23]),
                1000*np.arctan2(torso[2],torso[1]),shift,height,
                *(p[16]-hip),*(p[15]-hip),
                *(1000*pole(p[12],p[14],p[16])),
                *(1000*unit(p[[18,20,22]].mean(0)-p[16])),
                *(p[[7,8]].mean(0)-shoulders),
                *(1000*pole(p[23],p[25],p[27])),*(1000*pole(p[24],p[26],p[28])),
                *[1000*f[i,2] for i in (16,15)],
            ])
        a = np.asarray(curve)
        a[:,4] *= 680/np.median(a[:,4])
        a[:,3:5] -= a[KEY,3:5].copy()
        takes.append(a)
    # Reject individual occlusion spikes, then smooth over one frame on
    # each side. Never mix across different athletes or across cuts.
    median = np.median(takes,axis=0)
    padded = np.pad(median,((1,1),(0,0)),mode='edge')
    filtered = (padded[:-2]+2*padded[1:-1]+padded[2:])/4
    return dict(contacts=contacts, key=KEY, frames=np.rint(filtered).astype(int).tolist())

if __name__ == '__main__':
    clips = {label:capture(*take) for label,take in TAKES.items()}
    Path('assets/cycles.json').write_text(json.dumps(clips,separators=(',',':'))+'\n')
