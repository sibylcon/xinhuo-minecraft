#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <ApplicationServices/ApplicationServices.h>

static void post(CGEventRef e){ CGEventPost(kCGHIDEventTap, e); CFRelease(e); }

int main(int argc,char**argv){
  if(argc<3){ fprintf(stderr,"usage: input click|move|scroll|key|hold|holdmouse|tap\n"); return 2; }
  if(!strcmp(argv[1],"move")){
    double x=atof(argv[2]), y=atof(argv[3]);
    CGAssociateMouseAndMouseCursorPosition(1);
    // 先小步移动再到达目标，确保游戏收到带 delta 的 mouseMoved 事件（warp 会抑制事件流）。
    for(int i=1;i<=4;i++){
      double xi=x-40.0*(4-i), yi=y-30.0*(4-i);
      CGPoint q=CGPointMake(xi,yi);
      post(CGEventCreateMouseEvent(NULL,kCGEventMouseMoved,q,kCGMouseButtonLeft));
      usleep(70000);
    }
    printf("moved %.0f,%.0f\n",x,y);
  } else if(!strcmp(argv[1],"scroll")){
    int dy=atoi(argv[2]);
    CGEventRef e=CGEventCreateScrollWheelEvent(NULL,kCGScrollEventUnitLine,1,dy);
    post(e);
    printf("scrolled %d\n",dy);
  } else if(!strcmp(argv[1],"type")){
    const char* str=argv[2];
    size_t n=strlen(str);
    CFIndex len=(CFIndex)n;
    UniChar* buf=(UniChar*)malloc(sizeof(UniChar)*n);
    for(size_t i=0;i<n;i++) buf[i]=(UniChar)(unsigned char)str[i];
    CGEventRef d=CGEventCreateKeyboardEvent(NULL,0,true);
    CGEventKeyboardSetUnicodeString(d,len,buf);
    post(d); usleep(120000);
    CGEventRef u=CGEventCreateKeyboardEvent(NULL,0,false);
    CGEventKeyboardSetUnicodeString(u,len,buf);
    post(u);
    free(buf);
    printf("typed %s\n",str);
  } else if(!strcmp(argv[1],"click")){
    double x=atof(argv[2]), y=atof(argv[3]);
    CGPoint p=CGPointMake(x,y);
    CGWarpMouseCursorPosition(p);
    usleep(120000);
    post(CGEventCreateMouseEvent(NULL,kCGEventMouseMoved,p,kCGMouseButtonLeft));
    usleep(60000);
    post(CGEventCreateMouseEvent(NULL,kCGEventLeftMouseDown,p,kCGMouseButtonLeft));
    usleep(90000);
    post(CGEventCreateMouseEvent(NULL,kCGEventLeftMouseUp,p,kCGMouseButtonLeft));
    printf("clicked %.0f,%.0f\n",x,y);
  } else if(!strcmp(argv[1],"keyto")){
    pid_t pid=atoi(argv[2]);
    CGKeyCode code=(CGKeyCode)atoi(argv[3]);
    int ms=atoi(argv[4]);
    CGEventRef d=CGEventCreateKeyboardEvent(NULL,code,true);
    CGEventPostToPid(pid,d); CFRelease(d);
    usleep(ms*1000);
    CGEventRef u=CGEventCreateKeyboardEvent(NULL,code,false);
    CGEventPostToPid(pid,u); CFRelease(u);
    printf("keyto %d %d %dms\n",pid,code,ms);
  } else if(!strcmp(argv[1],"moveto")){
    pid_t pid=atoi(argv[2]);
    double dx=atof(argv[3]), dy=atof(argv[4]);
    CGEventRef e=CGEventCreateMouseEvent(NULL,kCGEventMouseMoved,CGEventGetLocation(CGEventCreate(NULL)),kCGMouseButtonLeft);
    CGEventSetIntegerValueField(e,kCGMouseEventDeltaX,(int64_t)dx);
    CGEventSetIntegerValueField(e,kCGMouseEventDeltaY,(int64_t)dy);
    CGEventPostToPid(pid,e); CFRelease(e);
    printf("moveto %d %.0f,%.0f\n",pid,dx,dy);
  } else if(!strcmp(argv[1],"clickto")){
    pid_t pid=atoi(argv[2]);
    double x=atof(argv[3]), y=atof(argv[4]);
    int right=argc>5 && !strcmp(argv[5],"right");
    CGPoint q=CGPointMake(x,y);
    CGEventRef mv=CGEventCreateMouseEvent(NULL,kCGEventMouseMoved,q,kCGMouseButtonLeft);
    CGEventSetIntegerValueField(mv,kCGMouseEventDeltaX,0);
    CGEventPostToPid(pid,mv); CFRelease(mv);
    usleep(80000);
    CGEventRef d=CGEventCreateMouseEvent(NULL,right?kCGEventRightMouseDown:kCGEventLeftMouseDown,q,right?kCGMouseButtonRight:kCGMouseButtonLeft);
    CGEventPostToPid(pid,d); CFRelease(d);
    usleep(70000);
    CGEventRef u=CGEventCreateMouseEvent(NULL,right?kCGEventRightMouseUp:kCGEventLeftMouseUp,q,right?kCGMouseButtonRight:kCGMouseButtonLeft);
    CGEventPostToPid(pid,u); CFRelease(u);
    printf("clickto %d %.0f,%.0f %s\n",pid,x,y,right?"right":"left");
  } else if(!strcmp(argv[1],"typeto")){
    pid_t pid=atoi(argv[2]);
    const char* str=argv[3];
    size_t n=strlen(str);
    UniChar* buf=(UniChar*)malloc(sizeof(UniChar)*(n+1));
    for(size_t i=0;i<n;i++) buf[i]=(UniChar)(unsigned char)str[i];
    CGEventRef d=CGEventCreateKeyboardEvent(NULL,0,true);
    CGEventKeyboardSetUnicodeString(d,(CFIndex)n,buf);
    CGEventPostToPid(pid,d);
    usleep(60000);
    CGEventRef u=CGEventCreateKeyboardEvent(NULL,0,false);
    CGEventKeyboardSetUnicodeString(u,(CFIndex)n,buf);
    CGEventPostToPid(pid,u);
    free(buf);
    printf("typeto %d '%s'\n",pid,str);
  } else if(!strcmp(argv[1],"combo")){
    CGKeyCode a=(CGKeyCode)atoi(argv[2]), b=(CGKeyCode)atoi(argv[3]);
    CGEventRef d1=CGEventCreateKeyboardEvent(NULL,a,true); post(d1); usleep(90000);
    CGEventRef d2=CGEventCreateKeyboardEvent(NULL,b,true); post(d2); usleep(90000);
    CGEventRef u2=CGEventCreateKeyboardEvent(NULL,b,false); post(u2); usleep(90000);
    CGEventRef u1=CGEventCreateKeyboardEvent(NULL,a,false); post(u1);
    printf("combo %d+%d\n",a,b);
  } else if(!strcmp(argv[1],"hold")){
    CGKeyCode code=(CGKeyCode)atoi(argv[2]);
    int ms=atoi(argv[3]);
    CGEventRef d=CGEventCreateKeyboardEvent(NULL,code,true);
    post(d); usleep(ms*1000);
    CGEventRef u=CGEventCreateKeyboardEvent(NULL,code,false);
    post(u);
    printf("held %d %dms\n",code,ms);
  } else if(!strcmp(argv[1],"holdmouse")){
    int left=!strcmp(argv[2],"left");
    double y=400;
    CGEventRef mv=CGEventCreateMouseEvent(NULL,kCGEventMouseMoved,CGEventGetLocation(CGEventCreate(NULL)),left?kCGMouseButtonLeft:kCGMouseButtonRight);
    post(mv);
    int ms=atoi(argv[3]);
    CGEventRef d=CGEventCreateMouseEvent(NULL,left?kCGEventLeftMouseDown:kCGEventRightMouseDown,CGEventGetLocation(CGEventCreate(NULL)),left?kCGMouseButtonLeft:kCGMouseButtonRight);
    post(d); usleep(ms*1000);
    CGEventRef u=CGEventCreateMouseEvent(NULL,left?kCGEventLeftMouseUp:kCGEventRightMouseUp,CGEventGetLocation(CGEventCreate(NULL)),left?kCGMouseButtonLeft:kCGMouseButtonRight);
    post(u);
    printf("heldmouse %s %dms\n",argv[2],ms);
  } else if(!strcmp(argv[1],"tap")){
    CGKeyCode code=(CGKeyCode)atoi(argv[2]);
    int n=atoi(argv[3]);
    for(int i=0;i<n;i++){
      CGEventRef d=CGEventCreateKeyboardEvent(NULL,code,true); post(d);
      usleep(60000);
      CGEventRef u=CGEventCreateKeyboardEvent(NULL,code,false); post(u);
      usleep(120000);
    }
    printf("tapped %d x%d\n",code,n);
  } else if(!strcmp(argv[1],"key")){
    CGKeyCode code=(CGKeyCode)atoi(argv[2]);
    int flags=0; for(int i=3;i<argc;i++) if(!strcmp(argv[i],"cmd")) flags|=kCGEventFlagMaskCommand;
    CGEventRef d=CGEventCreateKeyboardEvent(NULL,code,true);
    CGEventRef u=CGEventCreateKeyboardEvent(NULL,code,false);
    if(flags){ CGEventSetFlags(d,flags); CGEventSetFlags(u,flags); }
    post(d); usleep(80000); post(u);
    printf("key %d\n",code);
  }
  return 0;
}
