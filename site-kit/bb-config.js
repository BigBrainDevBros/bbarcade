/* bbarcade 的后台设置。整个站（首页和每个游戏）共用这一份。
   后台是 FaceOff 的那个 Supabase 项目：bbarcade 账号就是 FaceOff 账号，用户名和密码通用。
   下面的 key 是“可公开”的那一种（publishable），本来就是给网页用的；
   secret / service_role 那种钥匙绝不能写进任何网页文件。 */
(function (root) {
  var BB = (root.BB = root.BB || {});
  BB.BACKEND = {
    url: 'https://mvbqerbtkkzmgbphkpam.supabase.co',
    key: 'sb_publishable_O9-FIgNNx_o6_B1lycH3hA_S7sOig8I',
    /* 用户名换成内部地址时依次试的域名，顺序和 FaceOff 的 src/meta/account.js 一致，不能改 */
    domains: ['bigbraindevbros.github.io', 'users.noreply.github.com'],
  };
})(typeof window !== 'undefined' ? window : globalThis);
