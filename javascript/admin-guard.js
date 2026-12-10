(function () {
  const guardScript = document.currentScript;
  const appScript = guardScript && guardScript.dataset.appScript;
  const pageKey = guardScript && guardScript.dataset.pageKey;
  const supabaseUrl = "https://beyykzogvaemjvecbzkf.supabase.co";
  const supabaseKey = "sb_publishable_JDxS16gwlyg9SxF0T2owYg_KKZqE9Gy";
  document.documentElement.style.visibility = "hidden";

  function redirectToAdmin() {
    const returnPath = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    window.location.replace(`admin.html?redirect=${encodeURIComponent(returnPath)}`);
  }

  async function loadAdminPage() {
    if (!appScript || !pageKey || !window.supabase?.createClient) {
      throw new Error("Admin page authentication could not be initialized.");
    }

    const client = window.supabase.createClient(supabaseUrl, supabaseKey);
    const { data: userData, error: userError } = await client.auth.getUser();
    if (userError || !userData.user) {
      redirectToAdmin();
      return;
    }

    const { data: access, error: accessError } = await client.rpc("get_my_admin_access");
    if (accessError) throw accessError;
    if (!access || access.is_admin !== true) {
      redirectToAdmin();
      return;
    }

    if (access.can_manage_pages !== true && !(access.pages || []).includes(pageKey)) {
      window.location.replace(`admin.html?denied=${encodeURIComponent(pageKey)}`);
      return;
    }

    window.peskyAdminClient = client;
    client.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") window.location.replace("admin.html");
    });
    document.documentElement.style.visibility = "";

    const pageScript = document.createElement("script");
    pageScript.src = appScript;
    pageScript.addEventListener("load", () => {
      if (document.readyState !== "loading") {
        document.dispatchEvent(new Event("DOMContentLoaded"));
      }
    }, { once: true });
    pageScript.onerror = () => {
      console.error(`Unable to load admin page script: ${appScript}`);
    };

    const appendScript = () => document.body.appendChild(pageScript);
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", appendScript, { once: true });
    } else {
      appendScript();
    }
  }

  loadAdminPage().catch((error) => {
    console.error("Admin access check failed:", error);
    redirectToAdmin();
  });
})();
