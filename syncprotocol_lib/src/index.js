const {onMessageReceived} = require("./Process")
const Store = require('electron-store')
const Listener = require('./Listener')
const {getThisDeviceType} = require('./DeviceType')
const {getAuth} = require("firebase/auth")
const {BackendConst} = require("./BackendProcess")
const crypto = window.require('crypto')
const WebSocket = require('ws')

function setConnectionOption(option) {
    global.globalOption = option
}

global.isListenerReconnect = false
global.isListenerRegistered = false
global.lastPairingKey = ""

String.format = function () {
    let s = arguments[0];
    for (let i = 0; i < arguments.length - 1; i++) {
        let reg = new RegExp("\\{" + i + "\\}", "gm");
        s = s.replace(reg, arguments[i + 1]);
    }
    return s;
}

function initialize(option, action) {
    global.globalOption = option
    global.isFindingDeviceToPair = false;
    global.isListeningToPair = false;
    global.actionListener = action
    global.pairingProcessList = []
    global.store = new Store()
    global.thisDeviceType = getThisDeviceType()
    Listener.init()

    function initPushReceiver() {
        const auth = getAuth();
        auth.currentUser.getIdToken(true).then(function (idToken) {
            let uri = String.format(BackendConst.API_ROUTE_SCHEMA, BackendConst.API_DOMAIN_WS,
                global.globalOption.printDebugLog ? BackendConst.API_DEBUG_ROUTE : BackendConst.API_PUBLIC_ROUTE, BackendConst.SERVICE_TYPE_PUSH_TRANSFER)

            let header = {}
            header[BackendConst.KEY_UID] = getShaHash(global.globalOption.pairingKey)
            header['Authorization'] = 'Bearer ' + idToken
            header['Content-Type'] = BackendConst.contentType

            let pushReceiveSocket = new WebSocket(uri, {
                headers: header
            })

            pushReceiveSocket.addEventListener('open', _ => {
                console.log("Push receiver service trying to open...")
            })

            pushReceiveSocket.addEventListener('message', event => {
                let data = Buffer.from(event.data).toString('utf-8')
                if (!global.isListenerRegistered && data.startsWith(BackendConst.STATUS_PUSH_CONNECTED)) {
                    global.isListenerRegistered = true
                    console.log("Push receiver service started via:", global.globalOption.pairingKey)
                } else if(global.isListenerRegistered) {
                    if (global.globalOption.enabled) onMessageReceived(JSON.parse(data))
                }
            })

            pushReceiveSocket.addEventListener('close', _ => {
                global.isListenerRegistered = false
                console.log("Push receiver service closed. trying reconnect...")
                retryConnection()
            })

            pushReceiveSocket.addEventListener('error', error => {
                global.isListenerRegistered = false
                if (global.globalOption.printDebugLog) {
                    console.log('receiver error: ', error)
                }

                console.log("Push receiver service closed with error. trying reconnect...")
                retryConnection()
            });
        })
    }

    function retryConnection() {
        if(!global.isListenerRegistered && !global.isListenerReconnect) {
            global.isListenerReconnect = true
            setTimeout(async () => {
                initPushReceiver()
                global.isListenerRegistered = false
            }, 3000)
        }
    }

    if (global.globalOption.printDebugLog) console.log('Starting service and registering a client')
    if (!global.isListenerRegistered) {
        initPushReceiver()
    } else if (global.globalOption.pairingKey !== global.lastPairingKey) {
        initPushReceiver()
        global.lastPairingKey = global.globalOption.pairingKey
    }
}

function getShaHash(input) {
    return crypto.createHash('sha512').update(input).digest('hex');
}

// noinspection JSUnusedGlobalSymbols
module.exports = {
    initialize, setConnectionOption
};
