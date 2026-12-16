#pragma once

#include <windows.h>

#include <filesystem>
#include <optional>
#include <string>
#include <vector>

#include <kasumi/platform/ksm_webview2_host.h>

namespace musicstorm {

HICON LoadApplicationIcon(HINSTANCE instance, int width, int height);
std::wstring ToWide(const std::string &value);
std::filesystem::path ExecutableDirectory();
std::optional<std::filesystem::path> LocalDataDirectory();
std::optional<std::wstring> CommandLineValue(const std::wstring &flag);
bool HasCommandLineFlag(const wchar_t *flag);

std::vector<std::string> ConfiguredCommands();
std::vector<std::string> ConfiguredPermissions();
std::vector<std::string> ConfiguredShellOrigins();
std::vector<std::string> ConfiguredHttpOrigins();
bool ConfiguredWindowDecorations();
bool ConfiguredWindowResizable();
std::string ConfiguredWindowBackgroundColor();
KSMWebView2LoadingOptions ConfiguredLoadingOptions();
int ConfiguredWindowWidth();
int ConfiguredWindowHeight();
int ConfiguredWindowMinWidth();
int ConfiguredWindowMinHeight();
int ConfiguredWindowMaxWidth();
int ConfiguredWindowMaxHeight();

void ShowRuntimePrompt(HWND owner);

} // namespace musicstorm
