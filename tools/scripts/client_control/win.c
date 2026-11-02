#include <stdio.h>
#include <ApplicationServices/ApplicationServices.h>
int main(int argc, char** argv){
  if(argc>1 && strcmp(argv[1],"trust")==0){ printf("AXtrusted=%d\n", AXIsProcessTrusted()); return 0; }
  CFArrayRef arr = CGWindowListCopyWindowInfo(kCGWindowListOptionOnScreenOnly|kCGWindowListExcludeDesktopElements, kCGNullWindowID);
  CFIndex n = CFArrayGetCount(arr);
  for(CFIndex i=0;i<n;i++){
    CFDictionaryRef w = CFArrayGetValueAtIndex(arr,i);
    CFNumberRef wid = CFDictionaryGetValue(w,kCGWindowNumber);
    CFStringRef owner = CFDictionaryGetValue(w,kCGWindowOwnerName);
    CFStringRef title = CFDictionaryGetValue(w,kCGWindowName);
    CFDictionaryRef b = CFDictionaryGetValue(w,kCGWindowBounds);
    int num=-1; if(wid) CFNumberGetValue(wid,kCFNumberIntType,&num);
    char ob[256]="?"; if(owner) CFStringGetCString(owner,ob,256,kCFStringEncodingUTF8);
    char tb[256]=""; if(title) CFStringGetCString(title,tb,256,kCFStringEncodingUTF8);
    CGRect r; CGRectMakeWithDictionaryRepresentation(b,&r);
    printf("wid=%d owner=%s title=%s bounds=%d,%d,%dx%d\n",num,ob,tb,(int)r.origin.x,(int)r.origin.y,(int)r.size.width,(int)r.size.height);
  }
  return 0;
}
