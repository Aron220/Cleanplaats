/**
 * Lets separate files join in at fixed moments, without the rest knowing them.
 *
 * An add-on is an object with a function for each moment it wants:
 *
 *   start()                  the settings are loaded and the panel is there
 *   panelCards(panelText)    markup for a card at the top of the panel
 *   panelOptions(panelText)  markup for a switch among the search results options
 *   panelReady()             the panel is on the page and its buttons work
 *   decorate(root)           something with a [data-scene] was drawn in root
 *   settingChanged(name)     a switch was used; return true when it was yours
 *   cleanup()                the page was gone through once more
 *   account(me)              the account was loaded; null after logging out
 */
var cleanplaatsAddOns = [];

function runAddOns(moment, ...details) {
    return cleanplaatsAddOns
        .filter(addOn => addOn[moment])
        .map(addOn => addOn[moment](...details));
}
