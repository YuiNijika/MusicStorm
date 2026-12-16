#include "app_window.h"

#include "app_options.h"

#include <kasumi/platform/ksm_window_frame.h>

namespace musicstorm {
namespace {

constexpr wchar_t kWindowClass[] = L"KasumiApplicationWindow";
constexpr wchar_t kWindowTitle[] = L"Music Storm";
LRESULT CALLBACK WindowProc(HWND window, UINT message, WPARAM wparam,
                            LPARAM lparam) {
  switch (message) {
  case WM_ERASEBKGND:
    return 1;
  case WM_CLOSE:
    DestroyWindow(window);
    return 0;
  case WM_DESTROY:
    PostQuitMessage(0);
    return 0;
  default:
    return DefWindowProcW(window, message, wparam, lparam);
  }
}

} // namespace

const wchar_t *ApplicationWindowTitle() { return kWindowTitle; }

bool RegisterApplicationWindow(HINSTANCE instance) {
  WNDCLASSEXW window_class{};
  window_class.cbSize = sizeof(window_class);
  window_class.hInstance = instance;
  window_class.lpfnWndProc = WindowProc;
  window_class.lpszClassName = kWindowClass;
  window_class.hCursor = LoadCursorW(nullptr, IDC_ARROW);
  window_class.hbrBackground = nullptr;
  window_class.hIcon =
      LoadApplicationIcon(instance, GetSystemMetrics(SM_CXICON),
                          GetSystemMetrics(SM_CYICON));
  window_class.hIconSm =
      LoadApplicationIcon(instance, GetSystemMetrics(SM_CXSMICON),
                          GetSystemMetrics(SM_CYSMICON));
  return RegisterClassExW(&window_class) != 0;
}

HWND CreateApplicationWindow(HINSTANCE instance) {
  HWND window =
      CreateWindowExW(0, kWindowClass, kWindowTitle, WS_OVERLAPPEDWINDOW,
                      CW_USEDEFAULT, CW_USEDEFAULT, ConfiguredWindowWidth(),
                      ConfiguredWindowHeight(), nullptr, nullptr, instance,
                      nullptr);
  if (!window) {
    return nullptr;
  }
  SendMessageW(window, WM_SETICON, ICON_BIG,
               reinterpret_cast<LPARAM>(LoadApplicationIcon(
                   instance, GetSystemMetrics(SM_CXICON),
                   GetSystemMetrics(SM_CYICON))));
  SendMessageW(window, WM_SETICON, ICON_SMALL,
               reinterpret_cast<LPARAM>(LoadApplicationIcon(
                   instance, GetSystemMetrics(SM_CXSMICON),
                   GetSystemMetrics(SM_CYSMICON))));
  if (!KSMWindowFrame::Configure(
          window, ConfiguredWindowDecorations(), ConfiguredWindowResizable(),
          ConfiguredWindowMinWidth(), ConfiguredWindowMinHeight(),
          ConfiguredWindowMaxWidth(), ConfiguredWindowMaxHeight())) {
    MessageBoxW(window,
                L"The application window frame could not be configured.",
                kWindowTitle, MB_OK | MB_ICONERROR);
    DestroyWindow(window);
    return nullptr;
  }
  return window;
}

} // namespace musicstorm
