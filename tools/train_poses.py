"""Extract joint tracks from the supplied 30 fps practice video. No frames are exported."""
from pathlib import Path
import sys
import json
import cv2
import numpy as np

cache = Path('.pose-deps')
sys.path.insert(0, str(cache.resolve()))
import mediapipe as mp

vision = mp.tasks.vision
video = cv2.VideoCapture(str(next(Path().glob('*BV1QfPWesE8v*.mp4'))))
assert video.isOpened() and abs(video.get(cv2.CAP_PROP_FPS) - 30) < .01

def extract(name, first, stop, rect):
    x, y, w, h = rect
    video.set(cv2.CAP_PROP_POS_FRAMES, first)
    opts = vision.PoseLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(model_asset_path=str(cache / 'pose.task')),
        running_mode=vision.RunningMode.VIDEO,
        min_pose_detection_confidence=.35, min_pose_presence_confidence=.35)
    rows = {}
    with vision.PoseLandmarker.create_from_options(opts) as detector:
        for index in range(first, stop):
            ok, frame = video.read()
            if not ok:
                break
            roi = cv2.cvtColor(frame[y:y+h, x:x+w], cv2.COLOR_BGR2RGB)
            image = mp.Image(image_format=mp.ImageFormat.SRGB, data=roi)
            result = detector.detect_for_video(image, round(index*1000/30))
            if not result.pose_landmarks:
                continue
            rows[index] = [[round(x+p.x*w), round(y+p.y*h), round(p.visibility, 2),
                            *[round(1000*a) for a in [q.x, q.y, q.z]]]
                           for p,q in zip(result.pose_landmarks[0],result.pose_world_landmarks[0])]
    (cache / (name+'.json')).write_text(json.dumps(rows))
    print(name, len(rows), 'of', stop-first, flush=True)

def track(name, contact, right_axis, before=9, after=11):
    # Estimate court axes relative to the fixed camera for each drill. Use
    # changes around contact, not the monocular estimate of absolute scale.
    raw = json.loads((cache / (name+'.json')).read_text())
    x,z = np.array(right_axis) / np.linalg.norm(right_axis)
    basis = np.array([[x,0,z],[0,-1,0],[z,0,-x]])
    result = []
    for i in range(contact-before, contact+after+1):
        frame = np.array(raw[str(i)])
        pts = frame[:,3:] @ basis
        hip = pts[[23,24]].mean(0)
        shoulder = pts[[11,12]].mean(0)
        def yaw(v):
            return np.arctan2(-v[2], v[0])*1000
        lean = np.arctan2(shoulder[2]-hip[2], shoulder[1]-hip[1])*1000
        # Recover vertical displacement from the image plane; hip-centred
        # 3-D landmarks alone lose the rise and fall of the pelvis.
        px = frame[:,:2]
        scale = 2.55 if name in ('black','blackServe') else 1.85 if name=='blackDrill' else 2.05
        height = (px[[27,28],1].mean()-px[[23,24],1].mean())*scale
        pelvis = hip - pts[[27,28]].mean(0)
        elbow = pts[14]-pts[12]
        shoulder_line = pts[12]-pts[11]
        roll = 1000*np.arctan2(shoulder_line[1], np.linalg.norm(shoulder_line[[0,2]]))
        head = pts[[7,8]].mean(0)-shoulder
        def knee(s):
            a = pts[23+s]-pts[25+s]
            b = pts[27+s]-pts[25+s]
            cosine = np.dot(a,b)/max(1,np.linalg.norm(a)*np.linalg.norm(b))
            return np.arccos(np.clip(cosine,-1,1))*1000
        result.append([yaw(pts[12]-pts[11]),yaw(pts[24]-pts[23]),lean,pelvis[0],
                       height,*list(pts[16]-hip),*list(pts[15]-hip),*list(elbow),
                       frame[16,2]*1000,knee(0),knee(1),np.linalg.norm(pts[27]-pts[28]),
                       roll,head[0],frame[15,2]*1000,*list(pts[13]-pts[11]), shoulder[0]-hip[0]])
    values = np.array(result)
    padded = np.pad(values, ((1,1),(0,0)), mode='edge')
    smooth = (padded[:-2]+2*values+padded[2:])/4
    return {'frame': contact, 'key': before, 'data': np.rint(smooth).astype(int).tolist()}

def export():
    near = [.46,-.89]
    clips = {
        'blue': {'fore': track('blueFH',7357,near), 'back': track('blue',61,near),
                 'quick': track('blueDrill',15468,near), 'serve': track('blueServe',11324,near)},
        'black': {'fore': track('blackDrill',17100,[.63,-.78]), 'back': track('black',51,[-.85,.53]),
                  'serve': track('blackServe',9023,[-.85,.53])},
    }
    for profile in clips.values():
        profile['stance'] = round(np.median([r[17] for r in profile['back']['data']]))
    Path('assets/training.json').write_text(json.dumps(clips,separators=(',',':')))

if __name__ == '__main__' and '--export' not in sys.argv:
    extract('blue', 0, 420, (36,130,810,925))
    extract('black', 0, 420, (1120,160,800,750))
    extract('blueDrill', 513*30, 523*30, (135,100,820,890))
    extract('blackDrill', 569*30, 581*30, (245,115,825,930))
    extract('blueFH', 7320, 7500, (0,180,775,850))
    extract('blueServe',11298,11337,(175,130,760,860))
    extract('blackServe',8995,9040,(965,130,740,750))
if __name__ == '__main__':
    export()
