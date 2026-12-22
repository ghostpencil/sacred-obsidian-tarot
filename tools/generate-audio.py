"""Original deterministic procedural audio drafts; requires numpy and ffmpeg.
No third-party samples, speech recordings or borrowed music."""
import json, math, subprocess, tempfile, wave
from pathlib import Path
import numpy as np
R=44100
PROVENANCE=('Effect cues: original deterministic procedural synthesis (tools/generate-audio.py), no third-party samples; '
            'drafts not mastered. Ambient: owner-supplied Suno track (Pro plan, owner holds rights), looped by '
            'tools/build-ambient.py; see its entry.')
ROOT=Path(__file__).resolve().parents[1]; OUT=ROOT/'assets/audio'
OUT.mkdir(parents=True,exist_ok=True)
rng=np.random.default_rng(837291)
def tvec(n):return np.arange(round(R*n))/R
def sine(t,f,p=0):return np.sin(2*np.pi*f*t+p)
def fade(t, a=.025, r=.4):
    return np.clip(t/a,0,1)**1.5*np.clip((t[-1]-t)/r,0,1)**1.5
def bell(t,fr=180,decay=.8):
    a=np.zeros_like(t)
    for f,w,d in [(1,.8,1),(2.03,.34,.6),(3.13,.16,.4),(4.81,.08,.25),(6.14,.04,.16)]:
        a+=w*sine(t,fr*f)*np.exp(-t/(decay*d))
    return a*np.clip(t/.013,0,1)
def noise(t,low,high):
    a=rng.normal(0,1,t.size); freq=np.fft.rfftfreq(a.size,1/R)
    sp=np.fft.rfft(a); band=(freq>=low)&(freq<=high)
    y=np.fft.irfft(sp*band,n=a.size); return y/(np.max(np.abs(y)) or 1)
def reverb(x):
    y=x.copy()
    for sec,amt in [(0.053,.16),(.109,.12),(.197,.10),(.353,.055),(.519,.032)]:
        j=int(sec*R); y[j:]+=x[:-j]*amt if j<len(x) else 0
    return y
def stereo(x):
    a=reverb(x); j=13*R//1000
    right=a.copy(); right[j:]=.92*a[j:]+.08*a[:-j]
    return np.column_stack([a,right])
def write(name,data,desc):
    if data.ndim==1:data=stereo(data)
    data=data/(max(np.max(np.abs(data)),1e-6))* (.29 if name=='ambient-crystal' else .54)
    data=np.clip(data,-1,1)
    pcm=(data*32767).astype('<i2')
    with tempfile.TemporaryDirectory() as d:
        tmp=Path(d)/'source.wav'
        with wave.open(str(tmp),'wb') as f:
            f.setparams((2,2,R,len(pcm),'NONE','not compressed'));f.writeframes(pcm.tobytes())
        dest=OUT/(name+'.ogg')
        subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(tmp),'-c:a','libvorbis','-q:a','5',str(dest)],check=True)
    peak=20*math.log10(max(np.max(np.abs(data)),1e-8)); rms=20*math.log10(max(np.sqrt(np.mean(data**2)),1e-8))
    return {'id':name,'file':name+'.ogg','durationSeconds':round(len(data)/R,3),'description':desc,'peakDbFSBeforeEncoding':round(peak,1),'rmsDbFSBeforeEncoding':round(rms,1)}
catalog=[]
# Smooth periodic drone with harmonic and inharmonic resonances. Each frequency
# is quantized to an integer number of cycles for a seamless raw 24-second loop.
# Replaced in the module on 2026-12-21 by the owner's track (tools/build-ambient.py), so this
# draft is no longer written; the code is kept only as the record of the original drone. The rng
# draws stay so the other cues come out byte-identical to before.
T=24; t=tvec(T)
def q(f):return round(f*T)/T
def ambient(ch):
    a=np.zeros_like(t)
    for i,(f,g) in enumerate([(55,.8),(82.5,.23),(110,.18),(164.8,.13),(220.1,.08),(277.2,.033),(331.9,.026)]):
        a+=g*sine(t,q(f),rng.uniform(-.7,.7)+ch*.11*i)*(.82+.18*sine(t,(i%3+1)/T,ch*.12))
    for f,g in [(115.2,.06),(302.32,.028),(483.8,.018),(613.4,.011)]:
        a+=g*sine(t,q(f),ch*.4)*(.6+.4*sine(t,2/T,f))
    return a
ambient(0); ambient(1)
t=tvec(1.1); x=(.60*bell(t,460,.17)+.10*noise(t,750,3000)*np.exp(-t*11))*fade(t,.01,.3)
catalog.append(write('deal',x,'Brief crystal wafer contact and delicate tail.'))
t=tvec(2.2); x=(bell(t,300,1.0)+.12*sine(t,508)*np.exp(-t*2)+.15*noise(t,500,2100)*np.exp(-((t-.24)/.19)**2))*fade(t,.03,.65)
catalog.append(write('reveal',x,'Neutral glass-like reveal bloom.'))
t=tvec(3.5); x=(bell(t,147,1.55)+.32*bell(t,222,1.25)+.10*sine(t,294)*np.exp(-t*1.6))*fade(t,.035,1.0)
catalog.append(write('divine',x,'Soft cathedral-like bell resonance.'))
t=tvec(2.4); x=(.30*sine(t,74)*np.exp(-t*4.8)+.26*noise(t,80,970)*np.exp(-t*7)+bell(t,178,.78)+.16*bell(t,385,.35))*fade(t,.018,.7)
catalog.append(write('martial',x,'Restrained metallic contact and low impact.'))
t=tvec(3); phase=2*np.pi*(180*t+21*t*t); x=(.24*np.sin(phase+.7*np.sin(2*np.pi*1.6*t))+.13*np.sin(phase*1.503)+.26*bell(t,340,.85)) *fade(t,.3,.9)
catalog.append(write('psychic',x,'Otherworldly rising spectral vibration.'))
t=tvec(3.2); x=(.42*sine(t,72)+.33*sine(t,75.3)+.11*sine(t,106.6)+.14*noise(t,80,570)*(.55+.45*sine(t,4.5)))*fade(t,.25,.8)
catalog.append(write('corruption',x,'Low dissonant granular rumble with no jump scare.'))
t=tvec(2.7); x=bell(t,420,.9)+.42*bell(t,671,.65); delay=int(.31*R); x[delay:]+=.28*bell(t[:-delay],540,.55); x*=fade(t,.025,.65)
catalog.append(write('fate',x,'Delicate silver crystal chimes.'))
t=tvec(3.4); x=(bell(t,98,1.75)+.25*bell(t,146.6,1.1)+.10*noise(t,120,530)*np.exp(-t*1.3))*fade(t,.05,1.1)
catalog.append(write('death',x,'Hollow low bell and distant fading resonance.'))
t=tvec(1.8); x=(.42*sine(t,165)*np.exp(-t*2)+.22*sine(t,222.2)*np.exp(-t*3)+.10*noise(t,300,1000)*np.exp(-t*3))*fade(t,.07,.7)
catalog.append(write('close',x,'A quiet extinguishing resonance.'))
# Keep cues this script does not make (the owner-supplied ambient) in their catalog entries.
old=json.loads((OUT/'catalog.json').read_text()) if (OUT/'catalog.json').exists() else {'cues':[]}
made={c['id'] for c in catalog}
catalog=[c for c in old['cues'] if c['id'] not in made]+catalog
(OUT/'catalog.json').write_text(json.dumps({'version':1,'provenance':PROVENANCE,'cues':catalog},indent=2)+'\n')
for v in catalog: print(v['file'],v['durationSeconds'],v['peakDbFSBeforeEncoding'],v['rmsDbFSBeforeEncoding'])
