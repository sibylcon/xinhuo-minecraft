#include <stdio.h>
#include <stdlib.h>
#include <ApplicationServices/ApplicationServices.h>
int main(int argc,char**argv){
  if(argc<2){ printf("usage: raise <pid>\n"); return 2; }
  pid_t pid=atoi(argv[1]);
  AXUIElementRef app=AXUIElementCreateApplication(pid);
  AXUIElementSetAttributeValue(app, CFSTR("AXFrontmost"), kCFBooleanTrue);
  CFTypeRef wins=NULL;
  AXError e=AXUIElementCopyAttributeValue(app, kAXWindowsAttribute, &wins);
  if(e!=kAXErrorSuccess || wins==NULL){ printf("no windows err=%d\n",(int)e); return 1; }
  CFIndex n=CFArrayGetCount((CFArrayRef)wins);
  for(CFIndex i=0;i<n;i++){
    AXUIElementRef w=(AXUIElementRef)CFArrayGetValueAtIndex((CFArrayRef)wins,i);
    char title[256]=""; CFTypeRef t=NULL;
    if(AXUIElementCopyAttributeValue(w,kAXTitleAttribute,&t)==kAXErrorSuccess && t){ CFStringGetCString((CFStringRef)t,title,256,kCFStringEncodingUTF8); CFRelease(t); }
    char role[64]=""; CFTypeRef r=NULL;
    if(AXUIElementCopyAttributeValue(w,kAXRoleAttribute,&r)==kAXErrorSuccess && r){ CFStringGetCString((CFStringRef)r,role,64,kCFStringEncodingUTF8); CFRelease(r); }
    printf("win[%d] role=%s title=%s\n",(int)i,role,title);
    AXUIElementPerformAction(w, kAXRaiseAction);
  }
  printf("raised %d windows for pid %d\n",(int)n,pid);
  return 0;
}
