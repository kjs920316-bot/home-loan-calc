package com.jakehomeloan.naechimban;

import android.util.Log;
import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.NoCredentialException;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

/** 구글 계정 선택창을 띄우고 서버가 확인할 로그인 증명(ID 토큰)만 돌려준다. 이메일·이름은 웹 화면에 넘기지 않는다. */
@CapacitorPlugin(name = "GoogleSignIn")
public class GoogleSignInPlugin extends Plugin {

    @PluginMethod
    public void signIn(PluginCall call) {
        String clientId = call.getString("clientId", "");
        if (clientId == null || clientId.isEmpty()) {
            call.reject("clientId가 없습니다.", "FAILED");
            return;
        }
        GetCredentialRequest request = new GetCredentialRequest.Builder()
            .addCredentialOption(new GetSignInWithGoogleOption.Builder(clientId).build())
            .build();
        CredentialManager.create(getContext()).getCredentialAsync(
            getActivity(),
            request,
            null,
            ContextCompat.getMainExecutor(getContext()),
            new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                @Override
                public void onResult(GetCredentialResponse response) {
                    Credential c = response.getCredential();
                    if (!(c instanceof CustomCredential) || !GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(c.getType())) {
                        call.reject("구글 로그인 결과가 아닙니다.", "FAILED");
                        return;
                    }
                    try {
                        JSObject out = new JSObject();
                        out.put("idToken", GoogleIdTokenCredential.createFrom(c.getData()).getIdToken());
                        call.resolve(out);
                    } catch (Exception e) {
                        call.reject("구글 로그인 결과를 읽지 못했습니다.", "FAILED");
                    }
                }

                @Override
                public void onError(@NonNull GetCredentialException e) {
                    Log.w("GoogleSignIn", e.getType() + " " + e.getMessage());
                    String code = e instanceof GetCredentialCancellationException ? "CANCELLED" : e instanceof NoCredentialException ? "NO_ACCOUNT" : "FAILED";
                    call.reject("구글 로그인 실패", code);
                }
            }
        );
    }
}
