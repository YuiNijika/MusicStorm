#include "app_options.h"

#include <shellapi.h>
#include <shlobj.h>

namespace musicstorm {
namespace {

constexpr int kApplicationIconResource = 101;

std::vector<std::string> ConfiguredValues(const std::string &configured) {
  std::vector<std::string> values;
  std::size_t start = 0;
  while (start < configured.size()) {
    const std::size_t separator = configured.find(',', start);
    const std::size_t end =
        separator == std::string::npos ? configured.size() : separator;
    if (end > start) {
      values.push_back(configured.substr(start, end - start));
    }
    if (separator == std::string::npos) {
      break;
    }
    start = separator + 1;
  }
  return values;
}

} // namespace

HICON LoadApplicationIcon(HINSTANCE instance, int width, int height) {
  const HICON icon = static_cast<HICON>(
      LoadImageW(instance, MAKEINTRESOURCEW(kApplicationIconResource),
                 IMAGE_ICON, width, height, LR_DEFAULTCOLOR | LR_SHARED));
  return icon ? icon : LoadIconW(nullptr, IDI_APPLICATION);
}

std::wstring ToWide(const std::string &value) {
  if (value.empty()) {
    return {};
  }
  const int size =
      MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, value.data(),
                          static_cast<int>(value.size()), nullptr, 0);
  if (size <= 0) {
    return {};
  }
  std::wstring result(static_cast<std::size_t>(size), L'\0');
  MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, value.data(),
                      static_cast<int>(value.size()), result.data(), size);
  return result;
}

std::filesystem::path ExecutableDirectory() {
  wchar_t buffer[MAX_PATH]{};
  const DWORD length = GetModuleFileNameW(
      nullptr, buffer, static_cast<DWORD>(std::size(buffer)));
  if (length == 0 || length == std::size(buffer)) {
    return std::filesystem::current_path();
  }
  return std::filesystem::path(buffer).parent_path();
}

std::optional<std::filesystem::path> LocalDataDirectory() {
  PWSTR known_folder = nullptr;
  if (FAILED(SHGetKnownFolderPath(FOLDERID_LocalAppData, KF_FLAG_CREATE,
                                  nullptr, &known_folder)) ||
      known_folder == nullptr) {
    return std::nullopt;
  }
  std::filesystem::path result(known_folder);
  CoTaskMemFree(known_folder);
  return result / L"Kasumi" / L"music-storm";
}

std::optional<std::wstring> CommandLineValue(const std::wstring &flag) {
  int argument_count = 0;
  LPWSTR *arguments = CommandLineToArgvW(GetCommandLineW(), &argument_count);
  if (!arguments) {
    return std::nullopt;
  }
  std::optional<std::wstring> value;
  for (int index = 1; index < argument_count; ++index) {
    const std::wstring argument = arguments[index];
    if (argument == flag) {
      if (index + 1 < argument_count) {
        value = arguments[index + 1];
      }
      break;
    }
    if (argument.starts_with(flag + L"=")) {
      value = argument.substr(flag.size() + 1);
      break;
    }
  }
  LocalFree(arguments);
  return value;
}

bool HasCommandLineFlag(const wchar_t *flag) {
  int argument_count = 0;
  LPWSTR *arguments = CommandLineToArgvW(GetCommandLineW(), &argument_count);
  if (!arguments) {
    return false;
  }
  bool found = false;
  for (int index = 1; index < argument_count; ++index) {
    if (std::wstring(arguments[index]) == flag) {
      found = true;
      break;
    }
  }
  LocalFree(arguments);
  return found;
}

std::vector<std::string> ConfiguredCommands() {
  return ConfiguredValues(KASUMI_APP_COMMANDS);
}

std::vector<std::string> ConfiguredPermissions() {
  return ConfiguredValues(KASUMI_APP_PERMISSIONS);
}

std::vector<std::string> ConfiguredShellOrigins() {
  return ConfiguredValues(KASUMI_SHELL_ALLOWED_ORIGINS);
}

std::vector<std::string> ConfiguredHttpOrigins() {
  return ConfiguredValues(KASUMI_HTTP_ALLOWED_ORIGINS);
}

bool ConfiguredWindowDecorations() {
#if defined(KASUMI_WINDOW_DECORATIONS)
  return KASUMI_WINDOW_DECORATIONS != 0;
#else
  return true;
#endif
}

bool ConfiguredWindowResizable() {
#if defined(KASUMI_WINDOW_RESIZABLE)
  return KASUMI_WINDOW_RESIZABLE != 0;
#else
  return true;
#endif
}

std::string ConfiguredWindowBackgroundColor() {
#if defined(KASUMI_WINDOW_BACKGROUND_COLOR)
  return "#" KASUMI_WINDOW_BACKGROUND_COLOR;
#else
  return {};
#endif
}

KSMWebView2LoadingOptions ConfiguredLoadingOptions() {
  KSMWebView2LoadingOptions options;
#if defined(KASUMI_LOADING_BACKGROUND_COLOR)
  options.background_color = "#" KASUMI_LOADING_BACKGROUND_COLOR;
#endif
#if defined(KASUMI_LOADING_CARD_COLOR)
  options.card_color = "#" KASUMI_LOADING_CARD_COLOR;
#endif
#if defined(KASUMI_LOADING_BORDER_COLOR)
  options.border_color = "#" KASUMI_LOADING_BORDER_COLOR;
#endif
#if defined(KASUMI_LOADING_TEXT_COLOR)
  options.text_color = "#" KASUMI_LOADING_TEXT_COLOR;
#endif
#if defined(KASUMI_LOADING_MUTED_TEXT_COLOR)
  options.muted_text_color = "#" KASUMI_LOADING_MUTED_TEXT_COLOR;
#endif
#if defined(KASUMI_LOADING_ACCENT_COLOR)
  options.accent_color = "#" KASUMI_LOADING_ACCENT_COLOR;
#endif
#if defined(KASUMI_LOADING_BRAND_TEXT)
  options.brand_text = KASUMI_LOADING_BRAND_TEXT;
#endif
#if defined(KASUMI_LOADING_EYEBROW)
  options.eyebrow = KASUMI_LOADING_EYEBROW;
#endif
#if defined(KASUMI_LOADING_TITLE)
  options.title = KASUMI_LOADING_TITLE;
#endif
#if defined(KASUMI_LOADING_MESSAGE)
  options.message = KASUMI_LOADING_MESSAGE;
#endif
#if defined(KASUMI_LOADING_HINT)
  options.hint = KASUMI_LOADING_HINT;
#endif
  return options;
}

int ConfiguredWindowWidth() {
#if defined(KASUMI_WINDOW_WIDTH)
  return KASUMI_WINDOW_WIDTH > 0 ? KASUMI_WINDOW_WIDTH : 1080;
#else
  return 1080;
#endif
}

int ConfiguredWindowHeight() {
#if defined(KASUMI_WINDOW_HEIGHT)
  return KASUMI_WINDOW_HEIGHT > 0 ? KASUMI_WINDOW_HEIGHT : 720;
#else
  return 720;
#endif
}

int ConfiguredWindowMinWidth() {
#if defined(KASUMI_WINDOW_MIN_WIDTH)
  return KASUMI_WINDOW_MIN_WIDTH > 0 ? KASUMI_WINDOW_MIN_WIDTH : 320;
#else
  return 320;
#endif
}

int ConfiguredWindowMinHeight() {
#if defined(KASUMI_WINDOW_MIN_HEIGHT)
  return KASUMI_WINDOW_MIN_HEIGHT > 0 ? KASUMI_WINDOW_MIN_HEIGHT : 240;
#else
  return 240;
#endif
}

int ConfiguredWindowMaxWidth() {
#if defined(KASUMI_WINDOW_MAX_WIDTH)
  return KASUMI_WINDOW_MAX_WIDTH;
#else
  return 0;
#endif
}

int ConfiguredWindowMaxHeight() {
#if defined(KASUMI_WINDOW_MAX_HEIGHT)
  return KASUMI_WINDOW_MAX_HEIGHT;
#else
  return 0;
#endif
}

void ShowRuntimePrompt(HWND owner) {
  MessageBoxW(owner,
              L"Music Storm needs the Microsoft Edge WebView2 Evergreen "
              L"Runtime.\n\n"
              L"Install it from "
              L"https://developer.microsoft.com/microsoft-edge/webview2/ "
              L"and start the application again.",
              L"WebView2 Runtime Required", MB_OK | MB_ICONWARNING);
}

} // namespace musicstorm
