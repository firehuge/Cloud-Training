/* ============ LABS ============ */
const allH=()=>S.appgws.flatMap(g=>g.pools.flatMap(p=>poolHealth(g,p)));
const vmOf=n=>S.vms.find(m=>m.name===n);
const toVm=(x,n)=>{const m=vmOf(n);return m&&x.q.dst==='vm:'+m.id;};
const allow80=s=>{const n=get('nsgs',s.nsgId);return!!n&&evalNsg(n,'Inbound',{sip:DEF_CLIENT,dip:'10.0.0.4',port:80,proto:'TCP'},s.vnetId).allow;};
const LABS=[
{id:'l1',t:'Deploy a public web VM',d:'Build a VNet from nothing, open one port, and reach your server from the Internet.',time:'15 min',load:()=>blank(),steps:[
 {t:'Create a VNet',h:'Open VNets & Subnets and choose Create VNet. The suggested address space is fine.',go:'vnets',c:()=>S.vnets.length>0},
 {t:'Add a subnet to it',h:'Choose Create subnet. Its range must fit inside the VNet. Leave NSG and route table empty for now.',go:'vnets',c:()=>S.subnets.length>0},
 {t:'Create an NSG and attach it to the subnet',h:'Open Network Security Groups, choose Create NSG and tick your subnet.',go:'nsgs',c:()=>S.subnets.some(s=>s.nsgId)},
 {t:'Allow TCP port 80 from the Internet',h:'On the NSG choose Add rule: Inbound, Allow, TCP, port 80, source Internet. Without it, the built-in DenyAllInBound rule drops the request.',go:'nsgs',c:()=>S.subnets.some(allow80)},
 {t:'Deploy a VM with a public IP on port 80',h:'Open Virtual Machines, choose Deploy VM, set Public IP to "Create a new public IP" and keep app port 80.',go:'vms',c:()=>S.vms.some(m=>m.pipId&&+m.port===80&&m.status==='Running')},
 {t:'Reach it from the Internet',h:'In the Traffic Simulator choose Internet client as the source and your VM under "VM public IP", then send the request.',go:'traffic',c:e=>hit(e,'trace',x=>x.ok&&x.q.src==='internet'&&x.q.dst.startsWith('vmpub'))},
 {t:'Now break it: send a request that fails',h:'Try one: stop the VM, add a Deny rule with a lower priority number, or attach a route table with 0.0.0.0/0 → None. Then send the request again and read the failing hop.',go:'traffic',c:e=>hit(e,'trace',x=>!x.ok&&x.q.dst.startsWith('vmpub'))},
 {t:'Undo the break and reach it again',h:'Follow the "How to fix" line in the trace, then send the request once more.',go:'traffic',c:e=>hit(e,'trace',x=>x.ok&&x.q.dst.startsWith('vmpub'))}],
 w:'You used the four things every reachable VM needs: a subnet, a route, an NSG rule and a public address.'},
{id:'l2',t:'Application Gateway and unhealthy probes',d:'Crash backends on purpose and watch the gateway react.',time:'15 min',load:()=>full(),steps:[
 {t:'Run the health probes with everything healthy',h:'Open Application Gateway and choose Run Health Probes Now on agw-prod.',go:'appgw',c:e=>hit(e,'probe',x=>x.ok===x.all&&x.all>1)},
 {t:'Crash the app on vm-web-01',h:'Open Virtual Machines and choose Crash app (500) on vm-web-01. Its health badge turns to Unhealthy.',go:'vms',c:()=>{const m=vmOf('vm-web-01');return!!m&&m.app==='error-500'&&allH().some(h=>h.t.id===m.id&&h.status==='Unhealthy');}},
 {t:'Send a burst of 10 through the gateway',h:'In the Traffic Simulator pick agw-prod with path / and choose Simulate Burst. All 10 should succeed, served only by the healthy VM.',go:'traffic',c:e=>hit(e,'burst',x=>x.ok===10&&x.backs===1&&x.q.dst.startsWith('gw')&&!String(x.q.path).startsWith('/api'))},
 {t:'Cause a real 502',h:'Crash or stop vm-web-02 as well, then send a request to path /. With no healthy backend the gateway answers 502.',go:'vms',c:e=>hit(e,'trace',x=>x.code===502)||hit(e,'burst',x=>x.ok===0&&x.q.dst.startsWith('gw'))},
 {t:'Find the 502s in Azure Monitor',h:'Open Azure Monitor Logs and type status=502 in the filter.',go:'logs',c:e=>hit(e,'filter',x=>/status\s*(=|==|:)\s*(502|5xx)/i.test(x.q)&&x.n>0)},
 {t:'Restore both VMs',h:'Choose Restore app (200), or Start if you stopped one. Every backend should be Healthy.',go:'vms',c:()=>{const h=allH();return h.length>1&&h.every(x=>x.status==='Healthy');}},
 {t:'Break the probe instead of the app',h:'On Application Gateway, edit pool-web and change the probe path to /wrong. The VMs are fine, yet both become Unhealthy with HTTP 404.',go:'appgw',c:()=>allH().some(h=>h.status==='Unhealthy'&&h.code===404)},
 {t:'Fix the probe and confirm a 200',h:'Set the probe path back to /health, then send a request to path /.',go:'appgw',c:e=>allH().every(h=>h.status==='Healthy')&&hit(e,'trace',x=>x.ok&&x.q.dst.startsWith('gw'))}],
 w:'A 502 means the gateway is fine but has nowhere healthy to send traffic. Check the probe reason first: it may be the app, the network, or the probe itself.'},
{id:'l3',t:'Hub-and-spoke with Virtual WAN',d:'Connect two isolated VNets through a central hub.',time:'15 min',load:()=>{const s=blank();s.preset='custom';s.vnets=[{id:'v_a',name:'vnet-spoke-a',cidr:'10.10.0.0/16',rgId:'rg_lab',region:'East US'},{id:'v_b',name:'vnet-spoke-b',cidr:'10.20.0.0/16',rgId:'rg_lab',region:'East US'}];s.nsgs=[{id:'n_s',name:'nsg-spokes',rgId:'rg_lab',rules:[]}];const sn=(id,v,n,c)=>({id,vnetId:v,name:n,cidr:c,routeTableId:'',nsgId:'n_s',natId:'',serviceEndpoint:false});s.subnets=[sn('s_a','v_a','snet-app','10.10.1.0/24'),sn('s_b','v_b','snet-app','10.20.1.0/24')];s.vms=[mkVm('vm_a','vm-spoke-a','rg_lab','s_a','10.10.1.4',80),mkVm('vm_b','vm-spoke-b','rg_lab','s_b','10.20.1.4',80)];return s;},steps:[
 {t:'See that the VNets are isolated',h:'In the Traffic Simulator send from vm-spoke-a to the private IP of vm-spoke-b. Azure has no route, so it drops the packet.',go:'traffic',c:e=>hit(e,'trace',x=>!x.ok&&x.q.src==='vm:vm_a'&&x.q.dst==='vm:vm_b')},
 {t:'Create a Virtual WAN hub',h:'Open Peering & Virtual WAN and choose Create Virtual WAN hub.',go:'hub',c:()=>S.hubs.length>0},
 {t:'Connect both VNets to the hub',h:'Choose Connect VNet twice, leaving route sharing on. No UDRs are needed: the hub teaches each VNet the other route.',go:'hub',c:()=>S.hubs.some(h=>h.connections.filter(c=>c.propagate).length>=2)},
 {t:'Send the same request again',h:'vm-spoke-a to vm-spoke-b should now pass through the hub. The built-in AllowVnetInBound rule covers hub-connected VNets.',go:'traffic',c:e=>hit(e,'trace',x=>x.ok&&x.q.src==='vm:vm_a'&&x.q.dst==='vm:vm_b')},
 {t:'Stop vnet-spoke-b from sharing its routes, then test',h:'Choose Stop sharing routes on vnet-spoke-b, then send the request again. It fails because nobody knows where 10.20.0.0/16 is.',go:'hub',c:e=>S.hubs.some(h=>h.connections.some(c=>c.vnetId==='v_b'&&!c.propagate))&&hit(e,'trace',x=>!x.ok&&x.q.dst==='vm:vm_b')},
 {t:'Repair it with a static hub route',h:'Choose Add static route: 10.20.0.0/16 with next hop vnet-spoke-b. Keep route sharing off, then send the request.',go:'hub',c:e=>S.hubs.some(h=>h.routes.length>0&&h.connections.some(c=>c.vnetId==='v_b'&&!c.propagate))&&hit(e,'trace',x=>x.ok&&x.q.src==='vm:vm_a'&&x.q.dst==='vm:vm_b')}],
 w:'A hub scales better than peering every pair: ten VNets need ten connections, not forty-five peerings.'},
{id:'l4',t:'Function, Blob Storage and managed identity',d:'Give code access to storage with no passwords anywhere.',time:'15 min',load:()=>blank(),steps:[
 {t:'Create a storage account and a container',h:'On Storage Accounts create an account with anonymous access off, then add a container named data.',go:'storage',c:()=>S.storage.some(a=>a.containers.length)},
 {t:'Create a managed identity',h:'Open Entra ID & RBAC and choose Create managed identity. It starts with no permissions.',go:'rbac',c:()=>S.identities.length>0},
 {t:'Create a function that writes a blob',h:'On Azure Functions, choose code "Write Blob to Storage", your container, and your managed identity. Keep the HTTP trigger.',go:'functions',c:()=>S.functions.some(f=>f.behavior==='write'&&f.identityId&&f.storageId)},
 {t:'Invoke it and watch it fail',h:'Choose Invoke. Storage answers 403 AuthorizationPermissionMismatch: the identity is known but has no role.',go:'functions',c:e=>hit(e,'invoke',x=>!x.ok)},
 {t:'Grant Storage Blob Data Contributor on that account only',h:'In Entra ID & RBAC choose Add role assignment: your identity, Storage Blob Data Contributor, scope = the storage account. Contributor would not work: it covers management, not blob data.',go:'rbac',c:()=>S.functions.some(f=>S.assignments.some(a=>a.principalId===f.identityId&&a.roleId==='role_sbdc'&&a.scopeType==='res'&&a.scopeId===f.storageId))},
 {t:'Invoke again and get a 200',h:'The function writes a blob. You can see it on the Storage page.',go:'functions',c:e=>hit(e,'invoke',x=>x.ok)},
 {t:'Find the earlier failure in the logs',h:'Open Azure Monitor Logs and filter with level=ERROR.',go:'logs',c:e=>hit(e,'filter',x=>/level\s*(=|==|:)\s*error/i.test(x.q)&&x.n>0)}],
 w:'No key or connection string was stored. Azure gave the function a token for its identity, and RBAC decided what that identity may do.'},
{id:'l5',t:'Production outage: find three faults',d:'The shop is down. Three separate changes broke it. Use traces and logs to find them.',time:'25 min',load:()=>broken(),steps:[
 {t:'Reproduce the outage',h:'Send a request from the Internet to agw-prod with path /.',go:'traffic',c:e=>hit(e,'trace',x=>x.code===502)},
 {t:'Fault 1: bring the website back',h:'Read the probe result on Application Gateway. It names the NSG rule that blocks the gateway. Remove that rule, then load / through the gateway.',go:'appgw',c:e=>{const h=allH();return h.length>0&&h.every(x=>x.status==='Healthy')&&hit(e,'trace',x=>x.ok&&x.q.dst.startsWith('gw')&&!String(x.q.path).startsWith('/api'));}},
 {t:'Fault 2: reconnect the web tier to the database',h:'Send from vm-web-01 to vm-db-01 on port 1433. The failing hop names a route table entry. Fix or delete it, then test again.',go:'traffic',c:e=>hit(e,'trace',x=>x.ok&&String(x.q.src).startsWith('vm:')&&toVm(x,'vm-db-01'))},
 {t:'Fault 3: get func-upload saving files again',h:'Invoke func-upload and read the log output. Compare its role on the storage account with what writing needs.',go:'functions',c:e=>hit(e,'invoke',x=>x.ok&&x.fn==='f_up')},
 {t:'Check you did not over-open anything',h:'nsg-web must not allow the Internet in, nsg-db must still block other VNet traffic, and id-func-upload must have data roles on the storage account only.',go:'nsgs',c:()=>{const w=get('subnets','s_web'),d=get('subnets','s_db');if(!w||!d)return false;const n=get('nsgs',w.nsgId),b=get('nsgs',d.nsgId);return!!n&&!!b&&!evalNsg(n,'Inbound',{sip:DEF_CLIENT,dip:'10.10.1.4',port:8080,proto:'TCP'},'v_web').allow&&!evalNsg(b,'Inbound',{sip:'10.10.2.9',dip:'10.20.1.4',port:1433,proto:'TCP'},'v_data').allow&&S.assignments.filter(a=>a.principalId==='mi_fn').every(a=>a.scopeType==='res'&&a.scopeId==='st_1'&&(a.roleId==='role_sbdc'||a.roleId==='role_sbdr'));}}],
 w:'Three layers, three tools: probe results for the gateway, the trace for routing, and function logs for permissions.'},
{id:'l6',t:'Lock down storage and apply least privilege',d:'An audit found customer files readable by anyone. Close every gap.',time:'20 min',load:()=>{const s=full();s.preset='custom';s.storage[0].containers.push({id:'ct_c',name:'customer-data',access:'Container',blobs:[mkBlob('customers.csv','id,name\n1,Ada\n2,Linus')]});s.users.push({id:'u_con',name:'contractor@contoso.com'});s.assignments.push({id:'ra_con',principalId:'u_con',roleId:'role_sbdc',scopeType:'sub',scopeId:''});return s;},steps:[
 {t:'Prove the leak',h:'On Storage, use Test access as Anonymous to read customer-data / customers.csv. It works, and that is the problem.',go:'storage',c:e=>hit(e,'storage',x=>x.ok&&!x.who)||hit(e,'trace',x=>x.ok&&x.q.auth==='anon'&&x.q.dst.startsWith('st'))},
 {t:'Turn off anonymous access for the account',h:'Choose Turn off anonymous access on stprodassets. This overrides every container setting.',go:'storage',c:()=>S.storage.every(a=>!a.allowAnon)},
 {t:'Confirm the leak is closed',h:'Run the same anonymous test. Expect 409 PublicAccessNotPermitted.',go:'storage',c:e=>hit(e,'storage',x=>x.code===409)||hit(e,'trace',x=>x.code===409)},
 {t:'Remove the contractor from subscription-wide write access',h:'In Entra ID & RBAC remove Storage Blob Data Contributor at Subscription scope from contractor@contoso.com.',go:'rbac',c:()=>!S.assignments.some(a=>a.principalId==='u_con'&&a.scopeType==='sub')},
 {t:'Give the contractor read-only access to this account',h:'Add role assignment: contractor, Storage Blob Data Reader, scope stprodassets.',go:'rbac',c:()=>{const a=S.assignments.filter(a=>a.principalId==='u_con');return a.length===1&&a[0].roleId==='role_sbdr'&&a[0].scopeType==='res'&&a[0].scopeId==='st_1';}},
 {t:'Verify that writes are denied',h:'In the Access checker pick the contractor, action "Write blobs (data)" and scope stprodassets. Expect Deny.',go:'rbac',c:e=>hit(e,'rbac',x=>!x.allow&&x.p==='u_con'&&x.act===BLOB+'write'&&x.sc.id==='st_1')},
 {t:'Allow only trusted subnets through the storage firewall',h:'Edit stprodassets: set Network access to Selected subnets only and tick snet-web and snet-functions.',go:'storage',c:()=>{const a=get('storage','st_1');return!!a&&a.netDefault==='Deny'&&a.allowedSubnets.includes('s_web')&&a.allowedSubnets.includes('s_fn');}},
 {t:'Check the web VM still works',h:'In the Traffic Simulator send from vm-web-01 to stprodassets, container uploads, Read, signed in as its managed identity.',go:'traffic',c:e=>hit(e,'trace',x=>x.ok&&(x.q.src==='vm:vm_1'||x.q.src==='vm:vm_2')&&x.q.dst==='st:st_1'&&x.q.auth==='identity')}],
 w:'Three independent gates now protect the data: no anonymous access, narrow roles, and a network firewall.'}];
Object.entries(META).forEach(([id,[lvl,cat,ct,story]])=>Object.assign(LABS.find(l=>l.id===id),{lvl,cat,ct:ct.split(' '),story}));
LABS.push(...SCN);
const curLab=()=>P.lab&&LABS.find(l=>l.id===P.lab.id);
function labTick(){const L=curLab();if(!L)return false;if(L.any){if(P.lab.ev.length>300)P.lab.ev=P.lab.ev.slice(-300);const was=(P.lab.did||[]).filter(Boolean).length,c=scnTick(L,P.lab),n=(P.lab.did||[]).filter(Boolean).length;if(c&&n===L.steps.length)P.done[L.id]=true;if(c&&n>was)setTimeout(()=>toast(n===L.steps.length?'Scenario complete: '+L.t:'Objective met: '+n+' of '+L.steps.length),30);return c;}
  let ch=false;while(P.lab.step<L.steps.length){let ok=false;try{ok=!!L.steps[P.lab.step].c(P.lab.ev);}catch(e){}if(!ok)break;P.lab.step++;P.lab.ev=[];ch=true;}
  if(P.lab.ev.length>60)P.lab.ev=P.lab.ev.slice(-60);if(ch){if(P.lab.step>=L.steps.length)P.done[L.id]=true;setTimeout(()=>toast(P.lab&&P.lab.step>=L.steps.length?'Lab complete: '+L.t:'Step complete'),30);}return ch;}
function startLab(id){const L=LABS.find(l=>l.id===id),stash=P.lab?P.lab.stash:clone(S);animTok++;S=L.load();clock=null;if(S.appgws.length)seed();if(L.after)L.after();clock=null;LASTQ=null;resetWeb();P.lab={id,step:0,ev:[],stash};if(L.any)scnTick(L,P.lab);Object.assign(U,{trace:null,burst:null,sel:null,out:{},f:{},anim:-1,open:new Set(),logq:'',logt:'',logw:0,hint:false,view:'labs'});save();render();$('#main').scrollTop=0;}
function exitLab(){animTok++;const s=P.lab.stash;P.lab=null;if(s)S=normalize(s);else load('full');resetWeb();Object.assign(U,{trace:null,burst:null,sel:null,out:{},f:{},anim:-1,view:'labs'});save();render();toast('Your own environment is back');}
A.labst=d=>startLab(d.id);A.labex=()=>exitLab();A.labhint=()=>{U.hint=!U.hint;labBar();};
const stepOk=i=>{const L=curLab();return L.any?!!(P.lab.did||[])[i]:i<P.lab.step;};
function labBar(){const el=$('#lab'),L=curLab();el.hidden=!L;if(!L)return;const n=P.lab.step,fin=n>=L.steps.length,s=L.steps[n];
  el.innerHTML='<div class="lb1"><b>'+esc(L.t)+'</b><span class="lbp" aria-hidden="true">'+L.steps.map((_,i)=>'<i class="'+(stepOk(i)?'d':i===n?'n':'')+'"></i>').join('')+'</span></div><div class="lb2" role="status">'+(fin?'<strong>'+(L.any?'Scenario':'Lab')+' complete.</strong> '+esc(L.w):'<strong>'+(L.any?'Objective ':'Step ')+(n+1)+' of '+L.steps.length+':</strong> '+esc(s.t)+(U.hint?'<p>'+esc(s.h)+'</p>':''))+'</div><div class="acts">'+(fin?'':B(U.hint?'Hide help':'Show me how','labhint')+(U.view!==s.go?B('Open '+TITLE[s.go],'go',{v:s.go},'pri'):''))+B('All steps','go',{v:'labs'})+B('Exit lab','labex')+'</div>';}
/* labsView() is in v12.js */

/* ============ IaC VIEW ============ */
const nicVmB=`resource nic 'Microsoft.Network/networkInterfaces@2024-05-01' = {
  name: 'vm-iac-web-nic'
  location: location
  properties: {
    ipConfigurations: [
      {
        name: 'ipconfig1'
        properties: {
          subnet: {
            id: vnet::webSubnet.id
          }
          privateIPAllocationMethod: 'Dynamic'
          publicIPAddress: {
            id: pip.id
          }
        }
      }
    ]
  }
}

resource vm 'Microsoft.Compute/virtualMachines@2024-07-01' = {
  name: 'vm-iac-web'
  location: location
  properties: {
    hardwareProfile: {
      vmSize: 'Standard_B2s'
    }
    storageProfile: {
      imageReference: {
        publisher: 'Canonical'
        offer: 'ubuntu-24_04-lts'
        sku: 'server'
        version: 'latest'
      }
      osDisk: {
        createOption: 'FromImage'
      }
    }
    osProfile: {
      computerName: 'vm-iac-web'
      adminUsername: adminUsername
      linuxConfiguration: {
        disablePasswordAuthentication: true
        ssh: {
          publicKeys: [
            {
              path: '/home/\${adminUsername}/.ssh/authorized_keys'
              keyData: sshPublicKey
            }
          ]
        }
      }
    }
    networkProfile: {
      networkInterfaces: [
        {
          id: nic.id
        }
      ]
    }
  }
}
`;
const TFH=`terraform {
  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 4.0"
    }
  }
}

provider "azurerm" {
  features {}
  subscription_id = var.subscription_id
}

variable "subscription_id" {
  type = string
}

`;
const SAMPLES=[
{id:'web',t:'Public web VM with an NSG',bicep:`// A VNet, an NSG that allows HTTP, and one public web VM
param location string = resourceGroup().location
param adminUsername string = 'azureuser'
param sshPublicKey string

resource nsg 'Microsoft.Network/networkSecurityGroups@2024-05-01' = {
  name: 'nsg-iac-web'
  location: location
  properties: {
    securityRules: [
      {
        name: 'Allow-HTTP'
        properties: {
          priority: 100
          direction: 'Inbound'
          access: 'Allow'
          protocol: 'Tcp'
          sourcePortRange: '*'
          destinationPortRange: '80'
          sourceAddressPrefix: 'Internet'
          destinationAddressPrefix: '*'
        }
      }
    ]
  }
}

resource vnet 'Microsoft.Network/virtualNetworks@2024-05-01' = {
  name: 'vnet-iac'
  location: location
  properties: {
    addressSpace: {
      addressPrefixes: [
        '10.50.0.0/16'
      ]
    }
    subnets: [
      {
        name: 'snet-iac-web'
        properties: {
          addressPrefix: '10.50.1.0/24'
          networkSecurityGroup: {
            id: nsg.id
          }
        }
      }
    ]
  }

  resource webSubnet 'subnets' existing = {
    name: 'snet-iac-web'
  }
}

resource pip 'Microsoft.Network/publicIPAddresses@2024-05-01' = {
  name: 'pip-iac-web'
  location: location
  sku: {
    name: 'Standard'
  }
  properties: {
    publicIPAllocationMethod: 'Static'
  }
}

`+nicVmB,tf:'# A VNet, an NSG that allows HTTP, and one public web VM\n'+TFH+`variable "ssh_public_key" {
  type = string
}

resource "azurerm_resource_group" "main" {
  name     = "rg-iac-web"
  location = "eastus"
}

resource "azurerm_network_security_group" "web" {
  name                = "nsg-iac-web"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location

  security_rule {
    name                       = "Allow-HTTP"
    priority                   = 100
    direction                  = "Inbound"
    access                     = "Allow"
    protocol                   = "Tcp"
    source_port_range          = "*"
    destination_port_range     = "80"
    source_address_prefix      = "Internet"
    destination_address_prefix = "*"
  }
}

resource "azurerm_virtual_network" "main" {
  name                = "vnet-iac"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  address_space       = ["10.50.0.0/16"]
}

resource "azurerm_subnet" "web" {
  name                 = "snet-iac-web"
  resource_group_name  = azurerm_resource_group.main.name
  virtual_network_name = azurerm_virtual_network.main.name
  address_prefixes     = ["10.50.1.0/24"]
}

resource "azurerm_subnet_network_security_group_association" "web" {
  subnet_id                 = azurerm_subnet.web.id
  network_security_group_id = azurerm_network_security_group.web.id
}

resource "azurerm_public_ip" "web" {
  name                = "pip-iac-web"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  allocation_method   = "Static"
  sku                 = "Standard"
}

resource "azurerm_network_interface" "web" {
  name                = "vm-iac-web-nic"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location

  ip_configuration {
    name                          = "ipconfig1"
    subnet_id                     = azurerm_subnet.web.id
    private_ip_address_allocation = "Dynamic"
    public_ip_address_id          = azurerm_public_ip.web.id
  }
}

resource "azurerm_linux_virtual_machine" "web" {
  name                  = "vm-iac-web"
  resource_group_name   = azurerm_resource_group.main.name
  location              = azurerm_resource_group.main.location
  size                  = "Standard_B2s"
  admin_username        = "azureuser"
  network_interface_ids = [azurerm_network_interface.web.id]

  admin_ssh_key {
    username   = "azureuser"
    public_key = var.ssh_public_key
  }

  os_disk {
    caching              = "ReadWrite"
    storage_account_type = "StandardSSD_LRS"
  }

  source_image_reference {
    publisher = "Canonical"
    offer     = "ubuntu-24_04-lts"
    sku       = "server"
    version   = "latest"
  }
}
`},
{id:'hub',t:'Hub-and-spoke with Virtual WAN',bicep:`// Two spoke VNets joined by a Virtual WAN hub
param location string = resourceGroup().location

resource spokeA 'Microsoft.Network/virtualNetworks@2024-05-01' = {
  name: 'vnet-iac-spoke-a'
  location: location
  properties: {
    addressSpace: {
      addressPrefixes: [
        '10.61.0.0/16'
      ]
    }
    subnets: [
      {
        name: 'snet-app'
        properties: {
          addressPrefix: '10.61.1.0/24'
        }
      }
    ]
  }
}

resource spokeB 'Microsoft.Network/virtualNetworks@2024-05-01' = {
  name: 'vnet-iac-spoke-b'
  location: location
  properties: {
    addressSpace: {
      addressPrefixes: [
        '10.62.0.0/16'
      ]
    }
    subnets: [
      {
        name: 'snet-app'
        properties: {
          addressPrefix: '10.62.1.0/24'
        }
      }
    ]
  }
}

resource wan 'Microsoft.Network/virtualWans@2024-05-01' = {
  name: 'vwan-iac'
  location: location
  properties: {
    type: 'Standard'
  }
}

resource hub 'Microsoft.Network/virtualHubs@2024-05-01' = {
  name: 'vhub-iac'
  location: location
  properties: {
    addressPrefix: '10.60.0.0/23'
    sku: 'Standard'
    virtualWan: {
      id: wan.id
    }
  }
}

resource connA 'Microsoft.Network/virtualHubs/hubVirtualNetworkConnections@2024-05-01' = {
  parent: hub
  name: 'conn-spoke-a'
  properties: {
    remoteVirtualNetwork: {
      id: spokeA.id
    }
  }
}

resource connB 'Microsoft.Network/virtualHubs/hubVirtualNetworkConnections@2024-05-01' = {
  parent: hub
  name: 'conn-spoke-b'
  properties: {
    remoteVirtualNetwork: {
      id: spokeB.id
    }
  }
  dependsOn: [
    connA
  ]
}
`,tf:'# Two spoke VNets joined by a Virtual WAN hub\n'+TFH+`resource "azurerm_resource_group" "net" {
  name     = "rg-iac-network"
  location = "eastus"
}

resource "azurerm_virtual_network" "spoke_a" {
  name                = "vnet-iac-spoke-a"
  resource_group_name = azurerm_resource_group.net.name
  location            = azurerm_resource_group.net.location
  address_space       = ["10.61.0.0/16"]
}

resource "azurerm_subnet" "a_app" {
  name                 = "snet-app"
  resource_group_name  = azurerm_resource_group.net.name
  virtual_network_name = azurerm_virtual_network.spoke_a.name
  address_prefixes     = ["10.61.1.0/24"]
}

resource "azurerm_virtual_network" "spoke_b" {
  name                = "vnet-iac-spoke-b"
  resource_group_name = azurerm_resource_group.net.name
  location            = azurerm_resource_group.net.location
  address_space       = ["10.62.0.0/16"]
}

resource "azurerm_subnet" "b_app" {
  name                 = "snet-app"
  resource_group_name  = azurerm_resource_group.net.name
  virtual_network_name = azurerm_virtual_network.spoke_b.name
  address_prefixes     = ["10.62.1.0/24"]
}

resource "azurerm_virtual_wan" "main" {
  name                = "vwan-iac"
  resource_group_name = azurerm_resource_group.net.name
  location            = azurerm_resource_group.net.location
}

resource "azurerm_virtual_hub" "main" {
  name                = "vhub-iac"
  resource_group_name = azurerm_resource_group.net.name
  location            = azurerm_resource_group.net.location
  virtual_wan_id      = azurerm_virtual_wan.main.id
  address_prefix      = "10.60.0.0/23"
}

resource "azurerm_virtual_hub_connection" "a" {
  name                      = "conn-spoke-a"
  virtual_hub_id            = azurerm_virtual_hub.main.id
  remote_virtual_network_id = azurerm_virtual_network.spoke_a.id
}

resource "azurerm_virtual_hub_connection" "b" {
  name                      = "conn-spoke-b"
  virtual_hub_id            = azurerm_virtual_hub.main.id
  remote_virtual_network_id = azurerm_virtual_network.spoke_b.id
}
`},
{id:'st',t:'Private storage with least-privilege RBAC',bicep:`// A locked-down storage account and an identity that can only read blobs
param location string = resourceGroup().location
param storageName string = 'stiacdemo7k2m9'

resource identity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: 'id-iac-reader'
  location: location
}

resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: storageName
  location: location
  sku: {
    name: 'Standard_LRS'
  }
  kind: 'StorageV2'
  properties: {
    allowBlobPublicAccess: false
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
  }
}

resource blobs 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: storage
  name: 'default'
}

resource reports 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: blobs
  name: 'reports'
  properties: {
    publicAccess: 'None'
  }
}

// Storage Blob Data Reader
var readerRole = subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '2a2b9908-6ea1-4ae2-8e65-a410df84e7d1')

resource canRead 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storage.id, identity.id, readerRole)
  scope: storage
  properties: {
    roleDefinitionId: readerRole
    principalId: identity.properties.principalId
    principalType: 'ServicePrincipal'
  }
}
`,tf:'# A locked-down storage account and an identity that can only read blobs\n'+TFH+`resource "azurerm_resource_group" "data" {
  name     = "rg-iac-data"
  location = "eastus"
}

resource "azurerm_user_assigned_identity" "reader" {
  name                = "id-iac-reader"
  resource_group_name = azurerm_resource_group.data.name
  location            = azurerm_resource_group.data.location
}

resource "azurerm_storage_account" "reports" {
  name                            = "stiacdemo7k2m9"
  resource_group_name             = azurerm_resource_group.data.name
  location                        = azurerm_resource_group.data.location
  account_tier                    = "Standard"
  account_replication_type        = "LRS"
  min_tls_version                 = "TLS1_2"
  allow_nested_items_to_be_public = false
}

resource "azurerm_storage_container" "reports" {
  name                  = "reports"
  storage_account_id    = azurerm_storage_account.reports.id
  container_access_type = "private"
}

resource "azurerm_role_assignment" "reader" {
  scope                = azurerm_storage_account.reports.id
  role_definition_name = "Storage Blob Data Reader"
  principal_id         = azurerm_user_assigned_identity.reader.principal_id
  principal_type       = "ServicePrincipal"
}
`}];
const HOW={bicep:['az group create --name rg-demo --location eastus','az deployment group what-if --resource-group rg-demo --template-file main.bicep','az deployment group create --resource-group rg-demo --template-file main.bicep'],arm:['az group create --name rg-demo --location eastus','az deployment group what-if --resource-group rg-demo --template-file azuredeploy.json','az deployment group create --resource-group rg-demo --template-file azuredeploy.json'],tf:['terraform init','terraform plan -out tfplan','terraform apply tfplan']};
function iacView(){const k=U.iac,code=GEN[k](),n=iacNotes(k==='tf'),e=U.ed=U.ed||{lang:'bicep',s:'web',txt:SAMPLES[0].bicep};
  return card('Templates from your simulation','Updates whenever you change a resource',B('Copy','iccopy',{},'pri')+B('Download '+GNAME[k],'icdl'),
   '<div class="tabs" role="tablist">'+[['bicep','Bicep'],['arm','ARM JSON'],['tf','Terraform']].map(t=>'<button type="button" role="tab" data-a="ictab" data-id="'+t[0]+'" aria-selected="'+(k===t[0])+'">'+t[1]+'</button>').join('')+'<span>'+code.split('\n').length+' lines</span></div><pre class="code" id="iccode" tabindex="0">'+esc(code)+'</pre><h3>Deploy it for real</h3><pre>'+HOW[k].map(esc).join('\n')+'</pre>'+(n.length?'<h3>Before you deploy</h3><ul class="nl">'+n.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':''))+
  card('Deploy a template into the simulator','Load a sample or paste your own, preview the changes, then deploy','',
   '<div class="edl"><div class="f"><label for="eds">Sample</label><select id="eds">'+opts(SAMPLES.map(s=>[s.id,s.t]),e.s)+'</select></div><div class="f"><label for="edl">Language</label><select id="edl">'+opts([['bicep','Bicep'],['tf','Terraform']],e.lang)+'</select></div>'+B('Load sample','edload')+'</div><label class="sr" for="edt">Template</label><textarea id="edt" rows="18" spellcheck="false">'+esc(e.txt)+'</textarea><p class="mut">Supported: resource groups, VNets, subnets, NSGs, route tables, public IPs, NAT gateways, peerings, Virtual WAN, VMs, storage, identities and role assignments. Application Gateways and functions are skipped. Loops, conditions and modules are not supported.</p><div class="acts">'+B('Preview changes','edplan')+B('Deploy to simulator','eddep',{},'pri')+'</div><div id="edout">'+planHtml()+'</div>');}
function planHtml(){const p=U.plan;if(!p)return'';if(p.err)return'<p class="why" role="alert">'+esc(p.err)+'</p>';const c=o=>p.plan.filter(x=>x.op===o).length;return'<div class="res ok"><strong>'+(p.done?'Deployed':'Preview')+'</strong><span>'+c('+')+' to add, '+c('~')+' to change, '+c('=')+' unchanged</span></div><ul class="plan">'+p.plan.map(x=>'<li class="'+({'+':'a','~':'m','=':'u'}[x.op])+'"><b>'+x.op+'</b> '+esc(x.type+' '+x.name)+'</li>').join('')+p.skip.map(s=>'<li class="u"><b>!</b> Skipped: '+esc(s)+'</li>').join('')+'</ul>';}
function runPlan(dep){U.ed.txt=$('#edt').value;U.ed.lang=$('#edl').value;let r;try{r=planDeploy(U.ed.txt,U.ed.lang);}catch(e){U.plan={err:e.message};$('#edout').innerHTML=planHtml();return;}
  U.plan={plan:r.plan,skip:r.skip,done:dep};if(!dep){$('#edout').innerHTML=planHtml();return;}
  S=r.state;log(T_ACT,{operation:'Deploy template',resource:U.ed.lang==='tf'?'Terraform':'Bicep',principal:'trainee@contoso.com',status:'Succeeded',message:(U.ed.lang==='tf'?'terraform apply':'Bicep deployment')+': '+r.plan.filter(x=>x.op==='+').length+' added, '+r.plan.filter(x=>x.op==='~').length+' changed'});commit('Template deployed. See the topology map.');}
Object.assign(A,{ictab(d){U.iac=d.id;render();},iccopy(){copy(GEN[U.iac]());},icdl(){dl(GNAME[U.iac],GEN[U.iac](),'text/plain');toast(GNAME[U.iac]+' downloaded');},edload(){const s=SAMPLES.find(s=>s.id===$('#eds').value),l=$('#edl').value;U.ed={lang:l,s:s.id,txt:s[l]};U.plan=null;render();},edplan(){runPlan(false);},eddep(){runPlan(true);}});

