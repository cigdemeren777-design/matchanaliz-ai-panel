// Parser-blocking, static bootstrap: apply the saved theme before body content
// can be painted. It contains no user-controlled HTML or runtime credentials.
export const themeBootstrapScript='(function(){var theme="light";try{if(localStorage.getItem("matchanaliz-dark")==="true")theme="dark";}catch(e){}document.documentElement.dataset.theme=theme;})();';
