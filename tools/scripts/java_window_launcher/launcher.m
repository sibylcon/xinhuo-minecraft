#import <Foundation/Foundation.h>
#include <dlfcn.h>
#include <unistd.h>
#include <stdio.h>

// 在应用自身进程内启动 JVM，保留 NSBundle 身份；不 exec 外部 java。
typedef int (*LaunchJVM)(int, char **, int, const char **, int,
                        const char **, const char *, const char *,
                        const char *, const char *, unsigned char,
                        unsigned char, unsigned char, int);
int main(int argc, char **argv) {
    @autoreleasepool {
        NSBundle *bundle = NSBundle.mainBundle;
        NSString *path = [bundle pathForResource:@"launcher" ofType:@"json"];
        NSError *error = nil;
        NSData *data = [NSData dataWithContentsOfFile:path];
        NSDictionary *config = data ? [NSJSONSerialization JSONObjectWithData:data options:0 error:&error] : nil;
        if (![config isKindOfClass:NSDictionary.class] ||
            ![config[@"arguments"] isKindOfClass:NSArray.class] ||
            ![config[@"java_home"] isKindOfClass:NSString.class] ||
            ![config[@"working_directory"] isKindOfClass:NSString.class]) {
            fprintf(stderr, "启动配置无效\n"); return 2;
        }
        NSString *log = config[@"log"];
        if (log && (!freopen(log.fileSystemRepresentation, "a", stdout) ||
                    !freopen(log.fileSystemRepresentation, "a", stderr))) return 3;
        fprintf(stderr, "应用身份=%s 进程=%d\n", bundle.bundleIdentifier.UTF8String, getpid());
        if (chdir([config[@"working_directory"] fileSystemRepresentation])) return 4;
        NSString *lib = [config[@"java_home"] stringByAppendingPathComponent:@"lib/libjli.dylib"];
        void *handle = dlopen(lib.fileSystemRepresentation, RTLD_NOW | RTLD_GLOBAL);
        if (!handle) { fprintf(stderr, "%s\n", dlerror()); return 5; }
        LaunchJVM launch = (LaunchJVM)dlsym(handle, "JLI_Launch");
        if (!launch) return 6;
        NSArray *args = config[@"arguments"];
        char **jargv = calloc(args.count + 2, sizeof(char *));
        jargv[0] = strdup(argv[0]);
        for (NSUInteger i = 0; i < args.count; i++) {
            if (![args[i] isKindOfClass:NSString.class]) return 7;
            jargv[i + 1] = strdup([args[i] UTF8String]);
        }
        return launch((int)args.count + 1, jargv, 0, NULL, 0, NULL,
                      "21.0.13", "21", "java", "java", 0, 1, 0, 0);
    }
}
