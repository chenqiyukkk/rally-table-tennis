"""Extract serve joint positions from local videos; exports numbers, never images."""
import argparse
import json
from pathlib import Path
import sys
import cv2
import numpy as np

cache = Path('.pose-deps')
sys.path.insert(0, str(cache.resolve()))
import mediapipe as mp

def capture(video, start, end, rect):
    stream = cv2.VideoCapture(str(video))
    fps = stream.get(cv2.CAP_PROP_FPS)
    stream.set(cv2.CAP_PROP_POS_FRAMES, start)
    x, y, w, h = rect
    vision = mp.tasks.vision
    opts = vision.PoseLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(model_asset_path=str(cache/'pose.task')),
        running_mode=vision.RunningMode.VIDEO,
        min_pose_detection_confidence=.4, min_pose_presence_confidence=.4)
    rows = {}
    with vision.PoseLandmarker.create_from_options(opts) as detector:
        for i in range(start, end + 1):
            ok, frame = stream.read()
            if not ok: break
            roi = cv2.cvtColor(frame[y:y+h, x:x+w], cv2.COLOR_BGR2RGB)
            result = detector.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB,data=roi),
                                              round((i-start)*1000/fps))
            if result.pose_landmarks:
                rows[i] = [[p.x*w+x,p.y*h+y,p.visibility,q.x,q.y,q.z]
                           for p,q in zip(result.pose_landmarks[0],result.pose_world_landmarks[0])]
    stream.release()
    return rows

def export(rows, first, last, contact, toss, apex, axis, mirror, turn=0):
    # x and z are the camera's horizontal/optical axes. A fixed court
    # transform preserves the recorded shoulder and hip turns.
    x,z = np.asarray(axis)/np.linalg.norm(axis)
    basis = np.array([[x,0,z],[0,-1,0],[z,0,-x]])
    keys = sorted(rows)
    values = np.array([rows[i] for i in keys])
    # Fill only missing detections; bounded smoothing reduces landmark jitter.
    values = np.array([np.interp(np.arange(first,last+1),keys,col)
                       for col in values.reshape(len(keys),-1).T]).T.reshape(-1,33,6)
    world = values[:,:,3:] @ basis
    if mirror:
        # Mirror the left-handed athlete to our default right-handed player.
        pairs = [(1,4),(2,5),(3,6),(7,8),(9,10),(11,12),(13,14),(15,16),
                 (17,18),(19,20),(21,22),(23,24),(25,26),(27,28),(29,30),(31,32)]
        for a,b in pairs:
            world[:,[a,b]] = world[:,[b,a]]
            values[:,[a,b]] = values[:,[b,a]]
        world[:,:,0] *= -1
    c,s = np.cos(turn),np.sin(turn)
    rotation = np.array([[c,0,-s],[0,1,0],[s,0,c]])
    world = world @ rotation
    pads = np.pad(world,((1,1),(0,0),(0,0)),mode='edge')
    world = (pads[:-2]+2*world+pads[2:])/4
    joints = [0,7,8,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,31,32]
    result = []
    # Pelvis-centred world coordinates provide stable bone lengths. Rebuild
    # pelvis displacement relative to the feet and use a common court origin.
    midfeet = world[:,[27,28]].mean(axis=1)
    hip = world[:,[23,24]].mean(axis=1)
    # Keep the average foot centre stable, while allowing a filmed step.
    feetpx = values[:,[27,28],:2].mean(axis=1)
    heightpx = np.median(np.linalg.norm(values[:,[11,12],:2].mean(axis=1)-values[:,[23,24],:2].mean(axis=1),axis=1))
    pixel_scale = .48/max(heightpx,1)
    drift = np.clip((feetpx[:,0]-feetpx[contact-first,0])*pixel_scale,-.35,.35)
    for i,pose in enumerate(world):
        offset = -midfeet[i] + [0,.108,0]
        offset += np.array([drift[i]*x*(-1 if mirror else 1),0,drift[i]*z]) @ rotation
        loc = pose+offset
        result.append(np.rint(loc[joints]*1000).astype(int).tolist())
    return dict(fps=30, contact=contact-first, toss=toss-first, apex=apex-first,
                first=first, joints=joints, frames=result,
                confidence=np.round(values[:,joints,2],2).tolist())

if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('video', type=Path)
    parser.add_argument('--practice', type=Path, help='original Ma Long / Fan Zhendong practice video')
    args=parser.parse_args()
    first,last,contact=835,900,878
    samples=capture(args.video,first,last,(1050,190,810,885))
    print('Hook detected',len(samples),'of',last-first+1)
    if len(samples)<.85*(last-first+1): raise RuntimeError('Too many missing poses')
    hook=export(samples,first,last,contact,857,866,[.25,.968],True,1.10)
    profiles={'hook':hook}
    # Previously extracted practice starts are only references for other
    # serves; these drills do not establish every official serve technique.
    for name,raw,first,last,contact,release,apex,axis in [
        ('side','blackServe',8995,9039,9023,9005,9015,[-.85,.53]),
        ('back','blueServe',11298,11336,11324,11304,11314,[.46,-.89])]:
        path=cache/(raw+'.json')
        if path.exists():
            old=json.loads(path.read_text())
            rows={}
            for key,frame in old.items():
                a=np.asarray(frame,dtype=float)
                a[:,3:]/=1000
                rows[int(key)]=a.tolist()
            profiles[name]=export(rows,first,last,contact,release,apex,axis,False)
    if args.practice:
        if 'side' in profiles:
            profiles['axe']=profiles['side']
        # The source cuts between frames 9012 and 9013. Never interpolate
        # across that edit: use the continuous opening and recovery after it.
        first,last,contact=9013,9037,9020
        side=capture(args.practice,first,last,(1070,200,515,600))
        print('Side detected',len(side),'of',last-first+1)
        if len(side)<.85*(last-first+1): raise RuntimeError('Too many missing side poses')
        profiles['sideBlack']=export(side,first,last,contact,9014,9016,[-.85,.53],False)
        first,last,contact=8158,8187,8168
        blue=capture(args.practice,first,last,(300,180,620,720))
        print('Blue side detected',len(blue),'of',last-first+1)
        if len(blue)<.85*(last-first+1): raise RuntimeError('Too many missing blue side poses')
        profiles['side']=export(blue,first,last,contact,8159,8162,[.46,-.89],False)
    Path('assets/serves.json').write_text(json.dumps(profiles,separators=(',',':')))
