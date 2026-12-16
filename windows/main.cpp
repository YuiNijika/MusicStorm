#include <windows.h>

#include <commctrl.h>
#include <objbase.h>

#include <filesystem>
#include <memory>
#include <optional>
#include <string>
#include <vector>

#include <kasumi/commands/ksm_filesystem.h>
#include <kasumi/platform/ksm_webview2_host.h>

#include "app_options.h"
#include "app_window.h"
#include "musicstorm_plugin.h"
#include "web_content.h"

int WINAPI wWinMain(HINSTANCE instance, HINSTANCE, PWSTR, int show_command) {
  using namespace musicstorm;

  const bool smoke_test = HasCommandLineFlag(L"--smoke-test");
  const bool dev_mode = HasCommandLineFlag(L"--dev");
  const auto requested_url = CommandLineValue(L"--url");
  const std::wstring start_url =
      requested_url.value_or(L"https://app.local/index.html");
  const HRESULT com_result = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
  if (FAILED(com_result) && com_result != RPC_E_CHANGED_MODE) {
    return 1;
  }

  if (!KSMWebView2Host::IsRuntimeAvailable()) {
    if (!smoke_test) {
      ShowRuntimePrompt(nullptr);
    }
    if (SUCCEEDED(com_result)) {
      CoUninitialize();
    }
    return 1;
  }

  INITCOMMONCONTROLSEX controls{};
  controls.dwSize = sizeof(controls);
  controls.dwICC = ICC_STANDARD_CLASSES;
  InitCommonControlsEx(&controls);

  if (!RegisterApplicationWindow(instance)) {
    if (SUCCEEDED(com_result)) {
      CoUninitialize();
    }
    return 1;
  }
  HWND window = CreateApplicationWindow(instance);
  if (!window) {
    if (SUCCEEDED(com_result)) {
      CoUninitialize();
    }
    return 1;
  }

  WebContent content;
  std::wstring web_error;
  if (!PrepareWebContent(instance, window, CommandLineValue(L"--web-root"),
                         content, web_error)) {
    MessageBoxW(window, web_error.c_str(), ApplicationWindowTitle(),
                MB_OK | MB_ICONERROR);
    DestroyWindow(window);
    if (SUCCEEDED(com_result)) {
      CoUninitialize();
    }
    return 1;
  }

  const auto local_data = LocalDataDirectory();
  if (!local_data) {
    MessageBoxW(window, L"The local application data directory is unavailable.",
                ApplicationWindowTitle(), MB_OK | MB_ICONERROR);
    DestroyWindow(window);
    if (SUCCEEDED(com_result)) {
      CoUninitialize();
    }
    return 1;
  }
  const auto requested_data = CommandLineValue(L"--user-data-folder");
  std::filesystem::path webview_data;
  if (requested_data) {
    webview_data = *requested_data;
  } else if (smoke_test) {
    webview_data =
        *local_data / L"WebView2Smoke" / std::to_wstring(GetCurrentProcessId());
  } else {
    webview_data = *local_data / L"WebView2";
  }

  const auto file_system = CreateApplicationFileSystem(*local_data, content);
  auto host = std::unique_ptr<KSMWebView2Host>(new KSMWebView2Host(
      window, file_system, ConfiguredShellOrigins(), content.web_root,
      webview_data, smoke_test, content.web_resources, start_url, dev_mode,
      KASUMI_APP_VERSION, ConfiguredCommands(), ConfiguredWindowDecorations(),
      std::vector<std::shared_ptr<KSMPlugin>>{
          std::make_shared<MusicStormPlugin>()},
      ConfiguredPermissions(), ConfiguredHttpOrigins(),
      ConfiguredWindowBackgroundColor(), KSMWebView2ErrorPageOptions{},
      std::vector<std::string>{}, std::vector<std::string>{},
      ConfiguredLoadingOptions()));

  KSMWebView2Host *host_pointer = host.get();
  if (!host->Initialize(
          [window, smoke_test, show_command, host_pointer](
              bool success, const std::string &error) {
            if (success) {
              if (smoke_test) {
                ShowWindow(window, SW_HIDE);
              }
              return;
            }
            if (smoke_test) {
              PostQuitMessage(1);
              return;
            }
            ShowWindow(window, show_command);
            UpdateWindow(window);
            std::wstring message = ToWide(error);
            const std::wstring log_path =
                ToWide(host_pointer->last_log_path());
            if (!log_path.empty()) {
              message += L"\n\n日志文件:\n" + log_path;
            }
            MessageBoxW(window, message.c_str(), ApplicationWindowTitle(),
                        MB_OK | MB_ICONERROR);
          })) {
    if (!smoke_test) {
      ShowWindow(window, show_command);
      UpdateWindow(window);
    } else {
      host.reset();
      DestroyWindow(window);
      if (SUCCEEDED(com_result)) {
        CoUninitialize();
      }
      return 1;
    }
  }

  ShowWindow(window, smoke_test ? SW_SHOWNOACTIVATE : show_command);
  UpdateWindow(window);

  MSG message{};
  while (GetMessageW(&message, nullptr, 0, 0) > 0) {
    TranslateMessage(&message);
    DispatchMessageW(&message);
  }
  host->Close();
  host.reset();
  const int result = static_cast<int>(message.wParam);
  if (SUCCEEDED(com_result)) {
    CoUninitialize();
  }
  return result;
}
