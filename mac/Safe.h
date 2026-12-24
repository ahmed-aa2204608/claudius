#import <Foundation/Foundation.h>
// Runs something and gives the reason when macOS refuses it by throwing. Swift cannot catch that by itself.
NSString * _Nullable refused(void (NS_NOESCAPE ^ _Nonnull work)(void));
