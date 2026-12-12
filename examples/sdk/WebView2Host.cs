using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System;
using System.IO;
using System.Threading.Tasks;

// WinForms: call once after the control has a handle. Dispose the control with the form.
public static class WebView2Host
{
    public static async Task LoadAsync(WebView2 view, string stagedPath)
    {
        const string host = "gravity.example";
        const string page = "https://" + host + "/examples/sdk/index.html";
        string folder = Path.GetFullPath(stagedPath);
        if (!File.Exists(Path.Combine(folder, "examples", "sdk", "index.html")))
            throw new DirectoryNotFoundException("Stage the SDK assets first.");
        await view.EnsureCoreWebView2Async();
        if (view.IsDisposed) return;
        var core = view.CoreWebView2;
        core.Settings.AreHostObjectsAllowed = false;
        core.Settings.IsWebMessageEnabled = false;
        core.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
        core.NavigationStarting += (_, e) => e.Cancel = e.Uri != page;
        core.NewWindowRequested += (_, e) => e.Handled = true;
        core.SetVirtualHostNameToFolderMapping(host, folder, CoreWebView2HostResourceAccessKind.Deny);
        core.Navigate(page);
    }
}
