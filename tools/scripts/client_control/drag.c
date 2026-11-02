#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
#include <ApplicationServices/ApplicationServices.h>
static void post(CGEventRef e){ CGEventPost(kCGHIDEventTap,e); CFRelease(e); }
int main(int argc,char**argv){
  if(argc<5) return 2;
  double x1=atof(argv[1]),y1=atof(argv[2]),x2=atof(argv[3]),y2=atof(argv[4]);
  CGPoint a=CGPointMake(x1,y1);
  CGWarpMouseCursorPosition(a); usleep(150000);
  post(CGEventCreateMouseEvent(NULL,kCGEventMouseMoved,a,kCGMouseButtonLeft)); usleep(100000);
  post(CGEventCreateMouseEvent(NULL,kCGEventLeftMouseDown,a,kCGMouseButtonLeft)); usleep(200000);
  for(int i=1;i<=12;i++){
    CGPoint p=CGPointMake(x1+(x2-x1)*i/12.0, y1+(y2-y1)*i/12.0);
    post(CGEventCreateMouseEvent(NULL,kCGEventLeftMouseDragged,p,kCGMouseButtonLeft)); usleep(30000);
  }
  usleep(150000);
  CGPoint b=CGPointMake(x2,y2);
  post(CGEventCreateMouseEvent(NULL,kCGEventLeftMouseUp,b,kCGMouseButtonLeft));
  printf("dragged %.0f,%.0f -> %.0f,%.0f\n",x1,y1,x2,y2);
  return 0;
}
