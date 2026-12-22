"""Extract only geometric trajectories from the Konstanz T01 trial. Requires numpy.
Usage: python tools/extract_motion.py path/to/2022-11-08_A_T01_complete_final.pkl
See assets/CREDITS.md for attribution. No pickle object deserialization.
"""
import json
import pickletools
import sys
from pathlib import Path
import numpy as np


def xyz(points):
    # Optical frame (right, forward, up) -> Three.js (right, up, back).
    return points[..., [0, 2, 1]] * [1, 1, -1]


def unit(points):
    return points / np.linalg.norm(points, axis=-1, keepdims=True)


def yaw(axis):
    return np.unwrap(np.arctan2(-axis[:, 2], axis[:, 0]))


def clip(frame):
    # 37 keys, contact at index 16. Forehand/backhand inferred from the
    # racket's position relative to the hitting wrist, not dataset labels.
    sl = slice(frame - 32, frame + 41, 2)
    proximal = racket[sl]
    wrist = body[15, sl]
    pelvis = body[17, sl]
    base = (body[3, sl] + body[12, sl]) / 2
    shift = pelvis - base
    shoulders = body[13, sl] - body[4, sl]
    hips = body[11, sl] - body[2, sl]
    spine = (body[13, sl] + body[4, sl]) / 2 - pelvis
    lean = np.arctan2(spine[:, 2], spine[:, 1])
    rim = markers[sl]
    across = rim[:, 0] - rim[:, 1]
    tip = (rim[:, 2] + rim[:, 3] - rim[:, 0] - rim[:, 1]) / 2
    normal = unit(np.cross(across, tip))
    # Face +Z is the red side of the in-game bat.
    if np.sign(normal[16, 2]) != np.sign((proximal-wrist)[16, 0]):
        normal *= -1
    assert np.linalg.norm(proximal[16] - ball[frame]) < 65
    assert np.argmin(np.linalg.norm(racket[frame-4:frame+5]-ball[frame-4:frame+5],axis=1)) == 4
    keys = np.column_stack([
        shift - shift[16], yaw(hips)*1000, yaw(shoulders)*1000, lean*1000,
        proximal - pelvis, body[10, sl] - body[13, sl],
        body[6, sl] - pelvis, unit(proximal - wrist)*1000, normal*1000,
    ])
    assert np.isfinite(keys).all()
    return np.rint(keys).astype(int).tolist()


with open(sys.argv[1], 'rb') as source:
    blocks = []
    for op, value, _ in pickletools.genops(source):
        if op.name == 'BINBYTES' and len(value) % (24008*8) == 0:
            blocks.append(np.frombuffer(value, dtype='<f8').reshape(-1, 24008))
            if len(blocks) == 13:
                break
assert [blocks[i].shape[0] for i in (7, 8, 10, 12)] == [6, 12, 114, 3]
body = xyz(blocks[10].reshape(19, 6, -1)[:, 3:, :].transpose(0, 2, 1))
racket = xyz(blocks[7][3:].T)
markers = xyz(blocks[8].T.reshape(-1, 4, 3))
ball = xyz(blocks[12].T)
result = {str(i): clip(i) for i in (20565, 3279, 2775, 11384)}
target = Path(__file__).resolve().parents[1] / 'assets' / 'strokes.json'
target.write_text(json.dumps(result, separators=(',', ':')) + '\n', encoding='utf8')
