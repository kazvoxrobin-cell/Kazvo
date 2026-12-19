import cv2,numpy as np,os
i=cv2.imread('/home/claude/r3d/hero.png',0).astype(np.float32);h,w=i.shape
y=(np.arange(h)+.5)/h;ss=lambda a,b,x:(lambda u:u*u*(3-2*u))(np.clip((x-a)/(b-a),0,1))
i*=(1-ss(.86,1,y))[:,None];i=np.clip(i-3,0,255)
i=cv2.resize(i,(1440,810),interpolation=cv2.INTER_AREA).astype(np.uint8)
for q in(35,50,62):
    p=f'/tmp/hero{q}.webp';cv2.imwrite(p,cv2.merge([i]*3),[cv2.IMWRITE_WEBP_QUALITY,q]);print(q,os.path.getsize(p))
