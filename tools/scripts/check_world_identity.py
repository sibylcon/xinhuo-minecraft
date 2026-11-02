#!/usr/bin/env python3
"""只读比较两个 level.dat 的世界种子和名称，允许保存时间变化。"""
import gzip,io,struct,sys

def load(path):
 f=io.BytesIO(gzip.open(path,'rb').read())
 def n(fmt):return struct.unpack('>'+fmt,f.read(struct.calcsize('>'+fmt)))[0]
 def string():return f.read(n('H')).decode('utf-8')
 def payload(tag):
  if tag in range(1,7):return n({1:'b',2:'h',3:'i',4:'q',5:'f',6:'d'}[tag])
  if tag==7:return f.read(n('i'))
  if tag==8:return string()
  if tag==9:
   t=n('B');return [payload(t) for _ in range(n('i'))]
  if tag==10:
   d={}
   while True:
    t=n('B')
    if not t:return d
    key=string();d[key]=payload(t)
  if tag in (11,12):return [n('i' if tag==11 else 'q') for _ in range(n('i'))]
  raise ValueError(tag)
 t=n('B');string();return payload(t)['Data']
a,b=map(load,sys.argv[1:3])
for key in ('LevelName','WorldGenSettings','SpawnX','SpawnY','SpawnZ'):
 assert a[key]==b[key],key+' 变化'
print('世界名称、世界生成设置（含种子）和出生坐标保持一致')
