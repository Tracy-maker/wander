// Interact with the new optional receipt disclosure just as a traveller would.
// Keep the original payment/storage assertions; only reveal the controls first.
exports.revealReceiptDetails = async function(container){
 const details=container.locator('details.ww-receipt-details');
 if(!await details.evaluate(node=>node.open))await details.locator('summary').click();
};
