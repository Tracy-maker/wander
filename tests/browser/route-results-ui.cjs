// A saved-trip route shows its summary immediately; detailed results are opened deliberately.
async function openRouteDetails(page){
 const toggle=page.getByRole('button',{name:'Details ↓',exact:true});
 await toggle.waitFor();
 const tray=page.locator('.ww-route-results-tray');
 if(!(await tray.evaluate(el=>el.open)))await toggle.click();
}
module.exports={openRouteDetails};
