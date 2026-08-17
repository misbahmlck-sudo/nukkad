/* ==========================================================================
   NUKKAD — Firebase configuration.

   This is the configuration you supplied, unchanged. It is a module so the
   bridge can import it, and it is a separate file so the credentials sit in
   one place rather than being repeated in two HTML pages.

   On the API key: a Firebase Web API key is not a secret. It identifies the
   project to Google's servers and is designed to ship in client code — every
   Firebase web app exposes it. What actually protects your data is the
   Realtime Database security rules, so read database.rules.json in the project
   root before you go live. With the default test-mode rules, anyone holding
   this key can read and write your whole database, including orders and staff
   accounts.
   ========================================================================== */
export const firebaseConfig = {
  apiKey: 'AIzaSyCgV0D4B-l6uIUeBtZ5Dia5N9bjm7wIaE',
  authDomain: 'nukkad-94647.firebaseapp.com',
  databaseURL: 'https://nukkad-94647-default-rtdb.firebaseio.com',
  projectId: 'nukkad-94647',
  storageBucket: 'nukkad-94647.firebasestorage.app',
  messagingSenderId: '371961829203',
  appId: '1:371961829203:web:ab36c585b5be7ac2cdf3a6',
  measurementId: 'G-ZTZ74YZ0ZP'
};

/* The SDK version is pinned. An unpinned "latest" URL would let a future
   breaking release change behaviour on a page you did not touch. */
export const SDK = 'https://www.gstatic.com/firebasejs/10.12.2';

/* Where each existing feature lives in the database. Nothing here is a new
   idea about how the data should be shaped — these are the names the project
   already uses internally, given a path. */
export const PATHS = {
  cms: 'cms',            /* the published/draft document pair, verbatim */
  orders: 'orders',      /* what placeOrder() creates, keyed by push id  */
  reviews: 'reviews',    /* keyed by product id, then push id           */
  activity: 'activity',  /* the admin activity log, append-only         */
  shoppers: 'shoppers'   /* per-device cart, wishlist, compare, profile */
};
