#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>
#include <node_api.h>

// Read only the Displays window and press the display action for the named iPad.
// System Settings also offers a similarly named keyboard/mouse action.
static id attribute(id element, CFStringRef key) {
    CFTypeRef value = NULL;
    AXUIElementCopyAttributeValue((__bridge AXUIElementRef)element, key, &value);
    return CFBridgingRelease(value);
}

static BOOL press(id element) {
    return AXUIElementPerformAction((__bridge AXUIElementRef)element, kAXPressAction) == kAXErrorSuccess;
}

static BOOL isOliver(id text) {
    return [text isKindOfClass:NSString.class] &&
        [[text stringByReplacingOccurrencesOfString:@"’" withString:@"'"] isEqualToString:@"Oliver's iPad"];
}

static id findControl(id root, BOOL menuItem, NSTimeInterval deadline) {
    NSMutableArray *queue = [NSMutableArray arrayWithObject:root];
    for (NSUInteger i = 0; i < queue.count && i < 600 && NSProcessInfo.processInfo.systemUptime < deadline; i++) {
        id node = queue[i];
        id role = attribute(node, kAXRoleAttribute);
        if (menuItem && [role isEqual:@"AXMenuItem"] && [attribute(node, kAXIdentifierAttribute) isEqual:@"airplayvideo"] &&
            (isOliver(attribute(node, kAXTitleAttribute)) || isOliver(attribute(node, kAXDescriptionAttribute)))) return node;
        if (!menuItem && ([role isEqual:@"AXMenuButton"] || [role isEqual:@"AXPopUpButton"])) {
            NSString *description = attribute(node, kAXDescriptionAttribute);
            if ([attribute(node, kAXIdentifierAttribute) isEqual:@"plus"] ||
                [description hasPrefix:@"Display settings for "]) return node;
        }
        NSArray *children = attribute(node, kAXChildrenAttribute);
        if ([children isKindOfClass:NSArray.class]) [queue addObjectsFromArray:children];
    }
    return nil;
}

static const char *selectIPad(void) {
    if (!AXIsProcessTrusted()) return "permission";
    NSTimeInterval deadline = NSProcessInfo.processInfo.systemUptime + 8;
    id button = nil;
    while (NSProcessInfo.processInfo.systemUptime < deadline) {
        @autoreleasepool {
            NSRunningApplication *settings = [NSRunningApplication runningApplicationsWithBundleIdentifier:@"com.apple.systempreferences"].firstObject;
            // Stop if the presenter switches away during the attempt.
            if (button && !settings.active) return "unavailable";
            if (settings.active) {
                id app = CFBridgingRelease(AXUIElementCreateApplication(settings.processIdentifier));
                AXUIElementSetMessagingTimeout((__bridge AXUIElementRef)app, 0.35);
                id window = attribute(app, kAXFocusedWindowAttribute);
                if (button || (window && [attribute(window, kAXTitleAttribute) isEqual:@"Displays"])) {
                    if (!button) {
                        id candidate = findControl(window, NO, deadline);
                        if (candidate && press(candidate)) button = candidate;
                    } else {
                        id item = findControl(button, YES, deadline) ?: (window ? findControl(window, YES, deadline) : nil);
                        if (item) {
                            NSString *mark = attribute(item, kAXMenuItemMarkCharAttribute);
                            if (mark.length) return "selected";
                            if ([attribute(item, kAXEnabledAttribute) boolValue] && press(item)) return "selected";
                            return "unavailable";
                        }
                    }
                }
            }
        }
        [NSThread sleepForTimeInterval:0.20];
    }
    if (button) AXUIElementPerformAction((__bridge AXUIElementRef)button, kAXCancelAction);
    return "unavailable";
}

typedef struct {
    napi_async_work work;
    napi_deferred deferred;
    const char *outcome;
} Request;

static void execute(napi_env env, void *data) {
    @autoreleasepool { ((Request *)data)->outcome = selectIPad(); }
}

static void complete(napi_env env, napi_status status, void *data) {
    Request *request = data;
    napi_value result;
    napi_create_string_utf8(env, status == napi_ok ? request->outcome : "unavailable", NAPI_AUTO_LENGTH, &result);
    napi_resolve_deferred(env, request->deferred, result);
    napi_delete_async_work(env, request->work);
    free(request);
}

static napi_value connectIPad(napi_env env, napi_callback_info info) {
    Request *request = calloc(1, sizeof(Request));
    napi_value promise, name;
    napi_create_promise(env, &request->deferred, &promise);
    napi_create_string_utf8(env, "Sidecar display selection", NAPI_AUTO_LENGTH, &name);
    napi_status status = napi_create_async_work(env, NULL, name, execute, complete, request, &request->work);
    if (status == napi_ok) status = napi_queue_async_work(env, request->work);
    if (status != napi_ok) {
        if (request->work) napi_delete_async_work(env, request->work);
        free(request);
        napi_throw_error(env, NULL, "Could not start the display check.");
        return NULL;
    }
    return promise;
}

static napi_value init(napi_env env, napi_value exports) {
    napi_value fn;
    napi_create_function(env, "connectIPad", NAPI_AUTO_LENGTH, connectIPad, NULL, &fn);
    napi_set_named_property(env, exports, "connectIPad", fn);
    return exports;
}
NAPI_MODULE(sidecar, init)
